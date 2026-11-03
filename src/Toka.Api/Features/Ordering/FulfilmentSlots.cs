using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Bookings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Ordering;

/// <summary>
/// Fulfilment Slots (R32): quarter hours from 17:00 to 21:30, Tuesday to Sunday, each taking at most
/// ten Orders. Times are restaurant-local; the database enforces the per-slot limit.
/// </summary>
public static class FulfilmentSlots
{
    public const int OrdersPerSlot = 10;

    private static readonly TimeOnly First = new(17, 0);
    private static readonly TimeOnly Last = new(21, 30);
    private static readonly TimeSpan Step = TimeSpan.FromMinutes(15);

    /// <summary>How long the kitchen needs before the earliest slot: packing for takeaway, plus the ride for delivery.</summary>
    public static TimeSpan LeadTime(FulfilmentMethod method) => method == FulfilmentMethod.Delivery ? TimeSpan.FromMinutes(45) : TimeSpan.FromMinutes(30);

    public static IReadOnlyList<TimeOnly> On(DateOnly date)
    {
        if (date.DayOfWeek == DayOfWeek.Monday)
        {
            return [];
        }

        var slots = new List<TimeOnly>();
        for (var t = First; t <= Last; t = t.Add(Step))
        {
            slots.Add(t);
        }

        return slots;
    }

    /// <summary>The slots on a date, less any Closure of the whole day or of the Dinner Service the kitchen cooks for.</summary>
    public static IReadOnlyList<TimeOnly> On(DateOnly date, IEnumerable<Closure> closures) =>
        closures.Any(c => c.Date == date && c.Service is null or ServiceSchedule.Dinner) ? [] : On(date);

    public static async Task<IReadOnlyList<TimeOnly>> OpenOnAsync(TokaDbContext db, DateOnly date, CancellationToken ct) =>
        On(date, await db.Closures.AsNoTracking().Where(c => c.Date == date).Select(c => new Closure(c.Date, c.Service)).ToListAsync(ct));

    /// <summary>The first of the open slots the kitchen can make from a local time of ordering; null if none is left.</summary>
    public static TimeOnly? Earliest(IReadOnlyList<TimeOnly> open, TimeOnly now, FulfilmentMethod method)
    {
        var ready = now.ToTimeSpan() + LeadTime(method);
        return open.Cast<TimeOnly?>().FirstOrDefault(slot => slot!.Value.ToTimeSpan() >= ready);
    }
}
