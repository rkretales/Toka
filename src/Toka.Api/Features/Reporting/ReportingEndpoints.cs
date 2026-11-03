using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Reporting;

/// <summary>The Manager's reports. Figures are computed from the Cost Snapshots and sale lines as sold (ADR 0004).</summary>
public static class ReportingEndpoints
{
    public const int MaxPeriodDays = 366;
    public const int DefaultPeriodDays = 28;

    public sealed record OverviewResponse(string Currency, OverviewFigures Current, OverviewFigures Previous);

    private static readonly OrderStatus[] Fulfilled =
        [OrderStatus.Placed, OrderStatus.Accepted, OrderStatus.Preparing, OrderStatus.Ready, OrderStatus.OutForDelivery, OrderStatus.Completed];

    private static readonly BookingStatus[] Due = [BookingStatus.Arrived, BookingStatus.Seated, BookingStatus.Completed, BookingStatus.NoShow];

    public static IEndpointRouteBuilder MapReportingEndpoints(this IEndpointRouteBuilder routes)
    {
        var reports = routes.MapGroup("/api/staff/reports").WithTags("Reporting").RequireAuthorization(StaffPolicies.Manage);
        reports.MapGet("/overview", OverviewAsync);
        return routes;
    }

    private static async Task<IResult> OverviewAsync(DateOnly? from, DateOnly? to, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        var end = to ?? await clock.TodayAsync(ct);
        var start = from ?? end.AddDays(-(DefaultPeriodDays - 1));
        if (start > end || end.DayNumber - start.DayNumber + 1 > MaxPeriodDays)
        {
            return Problems.Validation("from", $"Choose a period of 1 to {MaxPeriodDays} days, with from before to.");
        }

        var (previousFrom, previousTo) = OverviewReport.PreviousPeriod(start, end);
        var facts = await LoadAsync(db, await clock.TimeZoneAsync(ct), previousFrom, end, time.GetUtcNow(), ct);
        return TypedResults.Ok(new OverviewResponse(
            await settings.CurrencyAsync(ct),
            OverviewReport.Compute(facts, start, end),
            OverviewReport.Compute(facts, previousFrom, previousTo)));
    }

    /// <summary>Everything sold or due between two restaurant-local dates, placed on the local day it happened.</summary>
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
            .Where(o => o.SlotStartsAt >= fromInstant && o.SlotStartsAt < toInstant && Fulfilled.Contains(o.Status))
            .ToListAsync(ct);

        var due = await db.Bookings.AsNoTracking()
            .Where(b => b.StartsAt >= fromInstant && b.StartsAt < toInstant && b.StartsAt < now && Due.Contains(b.Status))
            .Select(b => new { b.StartsAt, b.Status })
            .ToListAsync(ct);

        var events = await db.CateringEvents.AsNoTracking().Where(e => e.EventDate >= from && e.EventDate <= to).ToListAsync(ct);
        var eventIds = events.Select(e => e.Id).ToList();
        var latestNet = await db.QuoteVersions.AsNoTracking().IgnoreAutoIncludes()
            .Where(v => eventIds.Contains(v.EventId))
            .GroupBy(v => v.EventId)
            .Select(g => new { EventId = g.Key, Net = g.OrderByDescending(v => v.Number).Select(v => v.Net).First() })
            .ToDictionaryAsync(v => v.EventId, v => v.Net, ct);

        return new ReportFacts(
            [.. visits.Select(v =>
            {
                var local = Local(v.StartsAt);
                return new VisitFact(DateOnly.FromDateTime(local), local.Hour, local.Hour < 15 ? ServiceSchedule.Lunch : ServiceSchedule.Dinner, v.bill.Covers, v.bill.Net, v.GuestId, [.. v.bill.Lines.Select(Fact)]);
            })],
            [.. orders.Select(o =>
            {
                var local = Local(o.SlotStartsAt);
                return new OrderFact(DateOnly.FromDateTime(local), local.Hour, o.Method, o.Net, o.GuestId, [.. o.Lines.Select(Fact)]);
            })],
            [.. due.Select(b => new BookingDue(DateOnly.FromDateTime(Local(b.StartsAt)), b.Status == BookingStatus.NoShow))],
            [.. events.Select(e => new CateringFact(e.EventDate, e.Status, latestNet.GetValueOrDefault(e.Id), latestNet.ContainsKey(e.Id), e.ConfirmedAt is not null, e.GuestId))]);
    }
}
