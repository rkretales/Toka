using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Bookings;

/// <summary>Finds the one Booking a Manage Link authorises (ADR 0006).</summary>
public sealed class ManagedBookings(TokaDbContext db, TimeProvider time)
{
    /// <summary>A Manage Link stops working a week after the visit.</summary>
    public static readonly TimeSpan ValidAfterVisit = TimeSpan.FromDays(7);

    public async Task<Booking?> FindAsync(string token, CancellationToken ct)
    {
        var hash = ManageTokens.Hash(token);
        var booking = await db.Bookings.SingleOrDefaultAsync(b => b.ManageTokenHash == hash, ct);
        return booking is not null && time.GetUtcNow() < booking.EndsAt + ValidAfterVisit ? booking : null;
    }

    public static IResult NotFound() => Problems.NotFound("booking.not_found", "This booking link is not valid. Check the link in your confirmation email.");
}
