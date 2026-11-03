using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Reporting;

/// <summary>
/// The Manager's reports, computed from sale lines as sold. Food Cost % and menu engineering read
/// the Cost Snapshots of the period's sales (ADR 0004), not today's prices.
/// </summary>
public static class ReportingEndpoints
{
    public const int MaxPeriodDays = 366;
    public const int DefaultPeriodDays = 28;

    public sealed record OverviewResponse(string Currency, OverviewFigures Current, OverviewFigures Previous);

    public sealed record EngineeringSection(Guid SectionId, string Name, decimal AveragePopularityPercent, decimal? AverageMargin, IReadOnlyList<EngineeredDish> Dishes);

    public sealed record MenuEngineeringResponse(string Currency, DateOnly From, DateOnly To, IReadOnlyList<EngineeringSection> Sections);

    /// <summary>Paid Orders count once placed; a Rejected one was refunded and a Lapsed one never paid.</summary>
    private static readonly OrderStatus[] Paid =
        [OrderStatus.Placed, OrderStatus.Accepted, OrderStatus.Preparing, OrderStatus.Ready, OrderStatus.OutForDelivery, OrderStatus.Completed];

    /// <summary>A Booking whose time has passed was due unless it was cancelled or never confirmed; a Walk-in was never due.</summary>
    private static readonly BookingStatus[] NeverDue = [BookingStatus.Cancelled, BookingStatus.Lapsed, BookingStatus.PendingPayment];

    public static IEndpointRouteBuilder MapReportingEndpoints(this IEndpointRouteBuilder routes)
    {
        var reports = routes.MapGroup("/api/staff/reports").WithTags("Reporting").RequireAuthorization(StaffPolicies.Manage);
        reports.MapGet("/overview", OverviewAsync);
        reports.MapGet("/menu-engineering", MenuEngineeringAsync);
        return routes;
    }

    private static async Task<IResult> OverviewAsync(DateOnly? from, DateOnly? to, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        if (await PeriodAsync(from, to, clock, ct) is not var (start, end))
        {
            return BadPeriod();
        }

        var (previousFrom, previousTo) = OverviewReport.PreviousPeriod(start, end);
        var facts = await LoadAsync(db, await clock.TimeZoneAsync(ct), previousFrom, end, time.GetUtcNow(), ct);
        return TypedResults.Ok(new OverviewResponse(
            await settings.CurrencyAsync(ct),
            OverviewReport.Compute(facts, start, end),
            OverviewReport.Compute(facts, previousFrom, previousTo)));
    }

    /// <summary>R46 for each Menu Section: the Dish lines of Bills and Orders in the period, and every Dish on the menu.</summary>
    private static async Task<IResult> MenuEngineeringAsync(DateOnly? from, DateOnly? to, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        if (await PeriodAsync(from, to, clock, ct) is not var (start, end))
        {
            return BadPeriod();
        }

        var facts = await LoadAsync(db, await clock.TimeZoneAsync(ct), start, end, time.GetUtcNow(), ct);
        var dishes = await db.Dishes.AsNoTracking().Select(d => new { d.Id, Name = d.Name.En, d.SectionId, d.IsArchived }).ToListAsync(ct);
        var sectionOf = dishes.ToDictionary(d => d.Id, d => d.SectionId);
        var sections = await db.MenuSections.AsNoTracking().OrderBy(s => s.SortOrder).ToListAsync(ct);
        var sold = facts.Visits.SelectMany(v => v.Lines).Concat(facts.Orders.SelectMany(o => o.Lines))
            .Where(l => l.Kind == SaleLineKind.Dish && l.ItemId is { } id && sectionOf.ContainsKey(id))
            .Select(l => new SoldDish(l.ItemId!.Value, l.Name, sectionOf[l.ItemId.Value], l.Quantity, l.Net, l.Cost))
            .ToList();
        var offered = dishes.Where(d => !d.IsArchived).Select(d => new OfferedDish(d.Id, d.Name, d.SectionId)).ToList();
        var engineered = MenuEngineering.Classify(sold, offered).ToDictionary(s => s.SectionId);

        return TypedResults.Ok(new MenuEngineeringResponse(await settings.CurrencyAsync(ct), start, end, [.. sections
            .Where(s => engineered.ContainsKey(s.Id))
            .Select(s => new EngineeringSection(s.Id, s.Name.En, engineered[s.Id].AveragePopularityPercent, engineered[s.Id].AverageMargin, engineered[s.Id].Dishes))]));
    }

    private static async Task<(DateOnly From, DateOnly To)?> PeriodAsync(DateOnly? from, DateOnly? to, RestaurantClock clock, CancellationToken ct)
    {
        var end = to ?? await clock.TodayAsync(ct);
        var start = from ?? end.AddDays(-(DefaultPeriodDays - 1));
        return start > end || end.DayNumber - start.DayNumber + 1 > MaxPeriodDays ? null : (start, end);
    }

    private static IResult BadPeriod() => Problems.Validation("to", $"Choose a period of 1 to {MaxPeriodDays} days, ending on or after its start.");

    /// <summary>
    /// Everything sold or due between two restaurant-local dates, placed on the local day it
    /// happened, plus every Catering Event from the start onward for the pipeline.
    /// </summary>
    internal static async Task<ReportFacts> LoadAsync(TokaDbContext db, TimeZoneInfo zone, DateOnly from, DateOnly to, DateTimeOffset now, CancellationToken ct)
    {
        var fromInstant = Availability.ToInstant(from, TimeOnly.MinValue, zone);
        var toInstant = Availability.ToInstant(to.AddDays(1), TimeOnly.MinValue, zone);
        DateTime Local(DateTimeOffset instant) => TimeZoneInfo.ConvertTime(instant, zone).DateTime;
        static LineFact Fact(SaleLine l) => new(l.ItemId, l.Name, l.Kind, l.Quantity, l.Net, l.CostSnapshot);

        var visits = await db.Bills.AsNoTracking()
            .Join(db.Bookings, bill => bill.BookingId, booking => booking.Id, (bill, booking) => new { bill, booking.StartsAt, booking.GuestId })
            .Where(x => x.StartsAt >= fromInstant && x.StartsAt < toInstant)
            .ToListAsync(ct);

        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.SlotStartsAt >= fromInstant && o.SlotStartsAt < toInstant && Paid.Contains(o.Status))
            .ToListAsync(ct);

        var due = await db.Bookings.AsNoTracking()
            .Where(b => b.StartsAt >= fromInstant && b.StartsAt < toInstant && b.StartsAt < now && !b.IsWalkIn && !NeverDue.Contains(b.Status))
            .Select(b => new { b.StartsAt, b.Status })
            .ToListAsync(ct);

        var events = await db.CateringEvents.AsNoTracking().Where(e => e.EventDate >= from).ToListAsync(ct);
        var eventIds = events.Select(e => e.Id).ToList();
        var latest = (await db.QuoteVersions.AsNoTracking().Where(v => eventIds.Contains(v.EventId)).ToListAsync(ct))
            .GroupBy(v => v.EventId)
            .ToDictionary(g => g.Key, g => g.MaxBy(v => v.Number)!);

        return new ReportFacts(
            [.. visits.Select(v =>
            {
                var local = Local(v.StartsAt);
                return new VisitFact(DateOnly.FromDateTime(local), local.Hour, ServiceSchedule.ServiceAt(TimeOnly.FromDateTime(local)), v.bill.Covers, v.bill.Net, v.GuestId, [.. v.bill.Lines.Select(Fact)]);
            })],
            [.. orders.Select(o =>
            {
                var local = Local(o.SlotStartsAt);
                return new OrderFact(DateOnly.FromDateTime(local), local.Hour, o.Method, o.Net, o.GuestId, [.. o.Lines.Select(Fact)]);
            })],
            [.. due.Select(b => new BookingDue(DateOnly.FromDateTime(Local(b.StartsAt)), b.Status == BookingStatus.NoShow))],
            [.. events.Select(e => latest.TryGetValue(e.Id, out var v)
                ? new CateringFact(e.EventDate, e.Status, v.Net, Quoted: true, e.ConfirmedAt is not null, e.GuestId, [.. v.Lines.Select(Fact)])
                : new CateringFact(e.EventDate, e.Status, 0m, Quoted: false, Confirmed: false, e.GuestId))]);
    }
}
