using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Guests;

public sealed record GuestFigures(int Visits, DateOnly? LastVisit, int NoShows, Money Spend, bool IsRegular);

/// <summary>Visits, spend and the Regular rule for Guests, computed from what actually happened (R28).</summary>
public sealed class GuestStats(TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, TimeProvider time)
{
    public const int RegularVisits = 5;
    public static readonly TimeSpan RegularWindow = TimeSpan.FromDays(365);

    public async Task<IReadOnlyDictionary<Guid, GuestFigures>> ForAsync(IReadOnlyCollection<Guid> guestIds, CancellationToken ct)
    {
        var currency = await settings.CurrencyAsync(ct);
        var zone = await clock.TimeZoneAsync(ct);
        var since = time.GetUtcNow() - RegularWindow;

        var visits = await db.Bookings.AsNoTracking()
            .Where(b => b.GuestId != null && guestIds.Contains(b.GuestId.Value))
            .GroupBy(b => b.GuestId!.Value)
            .Select(g => new
            {
                GuestId = g.Key,
                Visits = g.Count(b => b.Status == BookingStatus.Completed),
                RecentVisits = g.Count(b => b.Status == BookingStatus.Completed && b.StartsAt >= since),
                LastVisit = g.Where(b => b.Status == BookingStatus.Completed).Max(b => (DateTimeOffset?)b.StartsAt),
                NoShows = g.Count(b => b.Status == BookingStatus.NoShow),
            })
            .ToDictionaryAsync(v => v.GuestId, ct);

        // Spend is net (R44): dine-in Bills now; Orders and Catering join as those modules land.
        var spend = await (
            from bill in db.Bills
            join booking in db.Bookings on bill.BookingId equals booking.Id
            where booking.GuestId != null && guestIds.Contains(booking.GuestId.Value)
            group bill by booking.GuestId!.Value into g
            select new { GuestId = g.Key, Net = g.Sum(b => b.Net) }).ToDictionaryAsync(s => s.GuestId, s => s.Net, ct);

        return guestIds.ToDictionary(id => id, id =>
        {
            var v = visits.GetValueOrDefault(id);
            DateOnly? last = v?.LastVisit is { } at ? DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, zone).DateTime) : null;
            return new GuestFigures(v?.Visits ?? 0, last, v?.NoShows ?? 0, new Money(spend.GetValueOrDefault(id), currency), IsRegular(v?.RecentVisits ?? 0));
        });
    }

    /// <summary>R28: Regular while a Guest has five or more completed visits in the last twelve months.</summary>
    public static bool IsRegular(int completedVisitsInLastYear) => completedVisitsInLastYear >= RegularVisits;
}
