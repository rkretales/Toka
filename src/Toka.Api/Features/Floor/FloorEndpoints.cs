using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Floor;

/// <summary>Live floor updates for hosts. Clients only listen.</summary>
public sealed class FloorHub : Hub
{
    public const string Path = "/hubs/floor";
}

/// <summary>Pushes "something changed" to open host screens; best effort, the change is already saved.</summary>
public sealed partial class FloorNotifier(IHubContext<FloorHub> hub, ILogger<FloorNotifier> logger) : IFloorNotifier
{
    public async Task BookingsChangedAsync(CancellationToken ct)
    {
        try
        {
            await FloorEndpoints.FloorChanged(hub, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            LogFailed(logger, ex);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not notify host screens of a booking change")]
    private static partial void LogFailed(ILogger logger, Exception exception);
}

/// <summary>The host stand: the day's Bookings on the floor plan, arrivals, Walk-ins and No-shows (R21, R24, R26).</summary>
public static class FloorEndpoints
{
    public sealed record FloorBooking(
        Guid Id,
        string Reference,
        Area Area,
        string LocalTime,
        string LocalEndTime,
        int PartySize,
        string GuestName,
        BookingStatus Status,
        IReadOnlyList<string> Tables,
        IReadOnlyList<string> Allergies,
        string DietaryNotes,
        string Occasion,
        string SeatingPreference,
        string Notes,
        Money? DepositPaid,
        bool DepositSettled,
        bool IsWalkIn);

    public sealed record FloorResource(Guid Id, string Code, Area Area, int Seats, int X, int Y, int Width, int Height);

    public sealed record FloorDay(DateOnly Date, IReadOnlyList<FloorBooking> Bookings, IReadOnlyList<FloorResource> Resources);

    public sealed record ServiceCovers(string Service, int Bookings, int Covers);

    public sealed record AllergyNote(string LocalTime, int PartySize, IReadOnlyList<string> Tables, Area Area, IReadOnlyList<string> Allergies, string DietaryNotes);

    public sealed record ServiceDay(DateOnly Date, IReadOnlyList<ServiceCovers> Services, IReadOnlyList<AllergyNote> Allergies);

    public sealed record StatusRequest(BookingStatus Status);

    public sealed record WalkInRequest([property: Required] string Area, [property: Range(1, 12)] int PartySize, [property: StringLength(120)] string? GuestName);

    public static IEndpointRouteBuilder MapFloorEndpoints(this IEndpointRouteBuilder routes)
    {
        var floor = routes.MapGroup("/api/staff").WithTags("Floor").RequireAuthorization(StaffPolicies.FrontOfHouse);
        floor.MapGet("/floor", GetDayAsync);
        floor.MapPost("/bookings/{id:guid}/status", SetStatusAsync);
        floor.MapPost("/walk-ins", WalkInAsync);
        routes.MapGet("/api/staff/service", GetServiceAsync).WithTags("Floor").RequireAuthorization(StaffPolicies.Service);
        // The hub only says that something changed; every Role may listen, as the kitchen follows the service too.
        routes.MapHub<FloorHub>(FloorHub.Path).RequireAuthorization(StaffPolicies.Service);
        return routes;
    }

    private static async Task<IResult> GetDayAsync(DateOnly date, HttpContext http, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, CancellationToken ct) =>
        TypedResults.Ok(await LoadDayAsync(date, http.User.IsInRole(StaffRoles.Manager), db, clock, settings, ct));

    /// <summary>A booking from this time on is dinner; before it, lunch.</summary>
    private static readonly TimeOnly DinnerFrom = new(16, 0);

    /// <summary>
    /// The service in figures, for every Role: covers by service and the allergies to cook around,
    /// with times and tables but no guest names, so the kitchen sees what it needs and not the floor.
    /// </summary>
    private static async Task<IResult> GetServiceAsync(DateOnly date, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var day = await LoadDayAsync(date, false, db, clock, settings, ct);
        var expected = day.Bookings.Where(b => b.Status is not (BookingStatus.NoShow or BookingStatus.PendingPayment)).ToList();
        var dinnerFrom = DinnerFrom.ToString("HH:mm", CultureInfo.InvariantCulture);
        ServiceCovers Covers(string service, IEnumerable<FloorBooking> bookings) => new(service, bookings.Count(), bookings.Sum(b => b.PartySize));
        return TypedResults.Ok(new ServiceDay(
            date,
            [Covers("lunch", expected.Where(b => string.CompareOrdinal(b.LocalTime, dinnerFrom) < 0)), Covers("dinner", expected.Where(b => string.CompareOrdinal(b.LocalTime, dinnerFrom) >= 0))],
            [.. expected.Where(b => b.Allergies.Count > 0 && b.Status != BookingStatus.Completed)
                .Select(b => new AllergyNote(b.LocalTime, b.PartySize, b.Tables, b.Area, b.Allergies, b.DietaryNotes))]));
    }

    internal static async Task<FloorDay> LoadDayAsync(DateOnly date, bool seesMoney, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var zone = await clock.TimeZoneAsync(ct);
        var dayStart = Availability.ToInstant(date, TimeOnly.MinValue, zone);
        var dayEnd = Availability.ToInstant(date.AddDays(1), TimeOnly.MinValue, zone);
        var bookings = await db.Bookings.AsNoTracking()
            .Where(b => b.StartsAt >= dayStart && b.StartsAt < dayEnd && b.Status != BookingStatus.Lapsed && b.Status != BookingStatus.Cancelled)
            .OrderBy(b => b.StartsAt)
            .ToListAsync(ct);
        // R29: what the guest told us on earlier visits is shown with tonight's booking.
        var guestIds = bookings.Where(b => b.GuestId != null).Select(b => b.GuestId!.Value).Distinct().ToList();
        var known = await db.Guests.AsNoTracking().Where(g => guestIds.Contains(g.Id)).ToDictionaryAsync(g => g.Id, g => g.Allergies, ct);
        var ids = bookings.Select(b => b.Id).ToList();
        var tables = (await (
            from a in db.BookingAssignments
            join r in db.Resources on a.ResourceId equals r.Id
            where ids.Contains(a.BookingId)
            select new { a.BookingId, r.Code }).ToListAsync(ct)).ToLookup(t => t.BookingId, t => t.Code);
        var resources = await db.Resources.AsNoTracking().OrderBy(r => r.Area).ThenBy(r => r.Code)
            .Select(r => new FloorResource(r.Id, r.Code, r.Area, r.Seats, r.X, r.Y, r.Width, r.Height)).ToListAsync(ct);

        // Hosts see whether a Deposit is settled, never the amount (Roles: no money figures for Hosts).
        var currency = await settings.CurrencyAsync(ct);
        string Local(DateTimeOffset instant) => LocalTime(instant, zone);

        return new FloorDay(date, [.. bookings.Select(b => new FloorBooking(
            b.Id, b.Reference, b.Area, Local(b.StartsAt), Local(b.EndsAt), b.PartySize, b.GuestName, b.Status,
            [.. tables[b.Id].Order(StringComparer.Ordinal)], (b.Allergies | (b.GuestId is { } g ? known.GetValueOrDefault(g) : Allergens.None)).ToCodes(),
            b.DietaryNotes, b.Occasion, b.SeatingPreference, b.Notes,
            seesMoney ? new Money(b.DepositPaid, currency) : null, b.DepositPaid >= b.DepositDue, b.IsWalkIn))], resources);
    }

    private static async Task<IResult> SetStatusAsync(Guid id, StatusRequest request, TokaDbContext db, CapacityClaims claims, IFloorNotifier floor, TimeProvider time, CancellationToken ct)
    {
        // Completed is reached only by closing a Bill; hosts move the evening along up to Seated or No-show.
        if (request.Status is not (BookingStatus.Arrived or BookingStatus.Seated or BookingStatus.NoShow))
        {
            return Problems.Validation("status", "Hosts set arrived, seated or no-show; a bill completes the visit.");
        }

        IResult? problem = null;
        var found = true;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            (problem, found) = (null, true);
            db.ChangeTracker.Clear();
            var booking = await db.Bookings.FromSql($"SELECT * FROM bookings WHERE id = {id} FOR UPDATE").SingleOrDefaultAsync(cancellation);
            if (booking is null)
            {
                found = false;
                return false;
            }

            switch (BookingTransitions.Check(booking.Status, request.Status, booking.StartsAt, time.GetUtcNow()))
            {
                case TransitionProblem.NotAllowed:
                    problem = Problems.Conflict("booking.transition_not_allowed", $"A {booking.Status} booking cannot become {request.Status}.");
                    return false;
                case TransitionProblem.TooEarlyForNoShow:
                    problem = Problems.Conflict("booking.too_early_for_no_show", "A booking can be marked as a no-show 30 minutes after its start time.");
                    return false;
            }

            booking.Status = request.Status;
            await db.SaveChangesAsync(cancellation);
            if (request.Status == BookingStatus.NoShow)
            {
                // The Deposit is kept as forfeited (R19); the Table goes back to the floor.
                await claims.ReleaseAsync(booking.Id, cancellation);
            }

            return true;
        }, ct);

        if (!found)
        {
            return Problems.NotFound("booking.not_found", "There is no booking with that id.");
        }

        if (problem is not null)
        {
            return problem;
        }

        await floor.BookingsChangedAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> WalkInAsync(WalkInRequest request, WalkIns walkIns, IFloorNotifier floor, RestaurantClock clock, CancellationToken ct)
    {
        if (!AreaCodes.TryParse(request.Area, out var area) || area == Area.Counter)
        {
            return Problems.Validation("area", "Walk-ins go to the dining-room or a tatami-room; the counter is seated by Seating.");
        }

        if (!BookingRules.PartySizeFits(area, request.PartySize, byStaff: true))
        {
            return Problems.Validation("partySize", "That party size does not fit this area.");
        }

        var booking = await walkIns.SeatAsync(area, request.PartySize, request.GuestName, ct);
        if (booking is null)
        {
            return Problems.Conflict("booking.capacity_taken", "No table is free for that party right now.");
        }

        await floor.BookingsChangedAsync(ct);
        var tables = await walkIns.TablesOfAsync(booking.Id, ct);
        var zone = await clock.TimeZoneAsync(ct);
        return TypedResults.Created((string?)null, new FloorBooking(
            booking.Id, booking.Reference, booking.Area, LocalTime(booking.StartsAt, zone), LocalTime(booking.EndsAt, zone),
            booking.PartySize, booking.GuestName, booking.Status, tables, [], "", "", "", "", null, true, true));
    }

    private static string LocalTime(DateTimeOffset instant, TimeZoneInfo zone) => TimeZoneInfo.ConvertTime(instant, zone).ToString("HH:mm", CultureInfo.InvariantCulture);

    public static Task FloorChanged(IHubContext<FloorHub> hub, CancellationToken ct) => hub.Clients.All.SendAsync("FloorChanged", ct);
}
