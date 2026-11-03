using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Floor;

/// <summary>A Walk-in: a party seated without a Booking, recorded so the visit counts (R26).</summary>
public sealed class WalkIns(TokaDbContext db, CapacityClaims claims, TimeProvider time)
{
    public static readonly TimeSpan Stay = TimeSpan.FromHours(2.5);

    public async Task<Booking?> SeatAsync(Area area, int partySize, string? guestName, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        var booking = new Booking
        {
            Reference = BookingMaker.NewReference(),
            Area = area,
            StartsAt = now,
            EndsAt = now + Stay,
            PartySize = partySize,
            Status = BookingStatus.Seated,
            GuestName = string.IsNullOrWhiteSpace(guestName) ? "Walk-in" : guestName.Trim(),
            GuestEmail = "",
            MadeByStaff = true,
            IsWalkIn = true,
            DepositLockAt = now,
            CreatedAt = now,
            ManageTokenHash = ManageTokens.Issue().Hash,
        };

        var seated = await db.InTransactionAsync(async (transaction, cancellation) =>
        {
            db.ChangeTracker.Clear();
            db.Bookings.Add(booking);
            await db.SaveChangesAsync(cancellation);
            return await claims.ClaimAsync(booking, transaction, cancellation);
        }, ct);

        return seated ? booking : null;
    }

    public async Task<IReadOnlyList<string>> TablesOfAsync(Guid bookingId, CancellationToken ct) =>
        await (from a in db.BookingAssignments
               join r in db.Resources on a.ResourceId equals r.Id
               where a.BookingId == bookingId
               orderby r.Code
               select r.Code).ToListAsync(ct);
}
