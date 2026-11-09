using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>One bookable start time, as a guest or host sees it.</summary>
public sealed record OfferedTime(Slot Slot, DateTimeOffset StartsAt, bool Available, int? SeatsLeft);

/// <summary>
/// Turns the Service Schedule into concrete instants and checks them against the booking rules and
/// current capacity. It answers "what can I offer?"; the database still has the final word when a
/// Booking is made (ADR 0002).
/// </summary>
public sealed class Availability(TokaDbContext db, RestaurantClock clock, TimeProvider time)
{
    public async Task<IReadOnlyList<OfferedTime>> OnAsync(DateOnly date, Area area, int partySize, bool byStaff, CancellationToken ct)
    {
        var schedule = await ScheduleAsync(date, ct);
        var zone = await clock.TimeZoneAsync(ct);
        var now = time.GetUtcNow();

        var slots = schedule.SlotsOn(date, area)
            .Select(slot => (Slot: slot, StartsAt: ToInstant(date, slot.Start, zone)))
            .ToList();
        if (slots.Count == 0)
        {
            return [];
        }

        var dayStart = slots[0].StartsAt;
        var dayEnd = slots.Max(s => s.StartsAt + s.Slot.Length);
        var capacity = await CapacityAsync(area, partySize, dayStart, dayEnd, ct);

        return [.. slots.Select(s =>
        {
            var facts = new BookingRequestFacts(area, partySize, s.StartsAt, Allergens.None, byStaff);
            var allowed = BookingRules.Check(facts, now).Count == 0;
            var (free, seatsLeft) = capacity(s.StartsAt, s.StartsAt + s.Slot.Length);
            return new OfferedTime(s.Slot, s.StartsAt, allowed && free, seatsLeft);
        })];
    }

    /// <summary>
    /// The days in the online booking window on which an Area has a time a guest may still book,
    /// for the guest calendar: after the two-hour cutoff today, and inside the window on its last
    /// day. A full day still counts as open, since its guests can join the Waitlist.
    /// </summary>
    public async Task<(DateOnly From, DateOnly To, IReadOnlyList<DateOnly> Open)> OpenDaysAsync(Area area, CancellationToken ct)
    {
        var from = await clock.TodayAsync(ct);
        var to = from.AddDays(BookingRules.BookingWindow.Days);
        var closures = await db.Closures.AsNoTracking().Where(c => c.Date >= from && c.Date <= to).Select(c => new Closure(c.Date, c.Service)).ToListAsync(ct);
        var schedule = ServiceSchedule.Standard(closures);
        var zone = await clock.TimeZoneAsync(ct);
        var now = time.GetUtcNow();

        var open = Enumerable.Range(0, to.DayNumber - from.DayNumber + 1)
            .Select(from.AddDays)
            .Where(date => schedule.SlotsOn(date, area).Any(slot =>
            {
                var startsAt = ToInstant(date, slot.Start, zone);
                return startsAt - now >= BookingRules.OnlineCutoff && startsAt - now <= BookingRules.BookingWindow;
            }))
            .ToList();
        return (from, to, open);
    }

    public async Task<ServiceSchedule> ScheduleAsync(DateOnly date, CancellationToken ct)
    {
        var closures = await db.Closures.AsNoTracking().Where(c => c.Date == date).Select(c => new Closure(c.Date, c.Service)).ToListAsync(ct);
        return ServiceSchedule.Standard(closures);
    }

    /// <summary>
    /// A local wall-clock time as an instant. A time skipped when the clocks go forward moves on by
    /// the gap; a time that happens twice when they go back takes the first (summer-time) occurrence.
    /// </summary>
    public static DateTimeOffset ToInstant(DateOnly date, TimeOnly localTime, TimeZoneInfo zone)
    {
        var local = date.ToDateTime(localTime, DateTimeKind.Unspecified);
        if (zone.IsInvalidTime(local))
        {
            local = local.AddHours(1);
        }

        var offset = zone.IsAmbiguousTime(local) ? zone.GetAmbiguousTimeOffsets(local).Max() : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    /// <summary>Loads the day's occupancy once and answers per slot: is there room, and (Counter) how many seats left.</summary>
    private async Task<Func<DateTimeOffset, DateTimeOffset, (bool Free, int? SeatsLeft)>> CapacityAsync(
        Area area, int partySize, DateTimeOffset dayStart, DateTimeOffset dayEnd, CancellationToken ct)
    {
        if (area == Area.Counter)
        {
            var now = time.GetUtcNow();
            var taken = await db.Bookings.AsNoTracking()
                .Where(b => b.Area == Area.Counter && b.StartsAt >= dayStart && b.StartsAt < dayEnd && Booking.Holding.Contains(b.Status))
                .Where(b => b.Status != BookingStatus.PendingPayment || b.PaymentDueBy > now) // an overdue hold no longer counts
                .GroupBy(b => b.StartsAt)
                .Select(g => new { StartsAt = g.Key, Seats = g.Sum(b => b.PartySize) })
                .ToDictionaryAsync(g => g.StartsAt, g => g.Seats, ct);
            return (start, _) =>
            {
                var left = CounterSeating.Seats - taken.GetValueOrDefault(start);
                return (left >= partySize, left);
            };
        }

        var resources = await db.Resources.AsNoTracking().Where(r => r.Area == area && r.Seats >= partySize).Select(r => r.Id).ToListAsync(ct);
        var (from, to) = (dayStart.UtcDateTime, dayEnd.UtcDateTime);
        var occupied = await db.BookingAssignments.AsNoTracking()
            .Where(a => resources.Contains(a.ResourceId) && a.Occupied.LowerBound < to && a.Occupied.UpperBound > from)
            .Select(a => new { a.ResourceId, From = a.Occupied.LowerBound, To = a.Occupied.UpperBound })
            .ToListAsync(ct);
        return (start, end) => (resources.Any(r => !occupied.Any(o => o.ResourceId == r && o.From < end.UtcDateTime && o.To > start.UtcDateTime)), null);
    }
}

public static class AreaCodes
{
    public static bool TryParse(string? code, out Area area)
    {
        (var ok, area) = code switch
        {
            "dining-room" => (true, Area.DiningRoom),
            "counter" => (true, Area.Counter),
            "tatami-room" => (true, Area.TatamiRoom),
            _ => (false, default),
        };
        return ok;
    }
}
