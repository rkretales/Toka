using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>R24: does this guest (same email) already hold another Booking on the same restaurant day?</summary>
public sealed class DuplicateBookings(TokaDbContext db, RestaurantClock clock)
{
    public async Task<bool> SameGuestSameDayAsync(Booking booking, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(booking.GuestEmail))
        {
            return false;
        }

        var zone = await clock.TimeZoneAsync(ct);
        var date = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(booking.StartsAt, zone).DateTime);
        var from = Availability.ToInstant(date, TimeOnly.MinValue, zone);
        var to = Availability.ToInstant(date.AddDays(1), TimeOnly.MinValue, zone);
        // ILIKE compares case-insensitively; escape the LIKE wildcards an address may contain.
        var pattern = booking.GuestEmail.Replace(@"\", @"\\", StringComparison.Ordinal).Replace("%", @"\%", StringComparison.Ordinal).Replace("_", @"\_", StringComparison.Ordinal);
        return await db.Bookings.AnyAsync(
            b => b.Id != booking.Id && EF.Functions.ILike(b.GuestEmail, pattern) && b.StartsAt >= from && b.StartsAt < to && Booking.Holding.Contains(b.Status), ct);
    }
}
