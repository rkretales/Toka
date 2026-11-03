using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>What the guest wants to change; null fields stay as they are.</summary>
public sealed record BookingChange(DateOnly? Date, TimeOnly? Time, int? PartySize, string? Occasion, string? DietaryNotes, string? SeatingPreference);

public sealed record ChangeOutcome(Booking? Booking, DepositChange DepositChange, Guid? TopUpPaymentId, BookingRefusal? Refusal, bool NotChangeable);

public sealed record CancelOutcome(Booking Booking, decimal Refunded);

/// <summary>
/// Changes and cancellations through the Manage Link, under the Cancellation Policy (R19, R20).
/// Each runs in one transaction that locks the Booking row first, so a payment approval or the
/// lapse sweeper cannot interleave, and a retried attempt starts again from the locked row.
/// </summary>
public sealed class BookingChanges(
    TokaDbContext db,
    BookingMaker maker,
    CapacityClaims claims,
    IPaymentProvider payments,
    BookingEmails emails,
    RestaurantClock clock,
    IFloorNotifier floor,
    TimeProvider time)
{
    private static readonly BookingStatus[] Changeable = [BookingStatus.Confirmed, BookingStatus.PendingPayment];

    private static readonly DepositChange None = new(0m, 0m);

    public async Task<ChangeOutcome> ChangeAsync(Guid bookingId, BookingChange change, CancellationToken ct)
    {
        var current = await db.Bookings.AsNoTracking().SingleAsync(b => b.Id == bookingId, ct);
        var now = time.GetUtcNow();
        if (!Changeable.Contains(current.Status) || current.StartsAt <= now)
        {
            return NotChangeable();
        }

        var local = await clock.LocalAsync(current.StartsAt, ct);
        var date = change.Date ?? DateOnly.FromDateTime(local);
        var start = change.Time ?? TimeOnly.FromDateTime(local);
        var partySize = change.PartySize ?? current.PartySize;
        var moves = date != DateOnly.FromDateTime(local) || start != TimeOnly.FromDateTime(local) || partySize != current.PartySize;

        // A party-size change on an unpaid Booking would leave two payments open: pay first, then change.
        if (partySize != current.PartySize && current.Status == BookingStatus.PendingPayment)
        {
            return NotChangeable();
        }

        BookingMaker.Placement? placed = null;
        if (moves)
        {
            placed = await maker.PlaceAsync(current.Area, date, start, partySize, current.Allergies, current.MadeByStaff, ct);
            if (placed.Refusal is { } refusal)
            {
                return new ChangeOutcome(null, None, null, refusal, false);
            }
        }

        Booking? changed = null;
        var depositChange = None;
        Guid? topUp = null;
        var done = await db.InTransactionAsync(async (transaction, cancellation) =>
        {
            (changed, depositChange, topUp) = (null, None, null);
            var booking = await LockAsync(bookingId, cancellation);
            if (!Changeable.Contains(booking.Status))
            {
                return false;
            }

            booking.Occasion = change.Occasion?.Trim() ?? booking.Occasion;
            booking.DietaryNotes = change.DietaryNotes?.Trim() ?? booking.DietaryNotes;
            booking.SeatingPreference = change.SeatingPreference?.Trim() ?? booking.SeatingPreference;

            if (placed is not null)
            {
                depositChange = booking.Status == BookingStatus.Confirmed
                    ? DepositPolicy.ChangeForPartySize(booking.Area, booking.DepositPaid, partySize, booking.DepositLockAt, now)
                    : None;
                booking.StartsAt = placed.StartsAt;
                booking.EndsAt = placed.EndsAt;
                booking.PartySize = partySize;
                booking.DepositDue = DepositPolicy.For(booking.Area, partySize);
                booking.DepositLockAt = DepositPolicy.LockAfterMove(booking.DepositLockAt, placed.StartsAt, now);

                await claims.ReleaseAsync(booking.Id, cancellation);
                await db.SaveChangesAsync(cancellation);
                if (!await claims.ClaimAsync(booking, transaction, cancellation))
                {
                    return false;
                }

                if (depositChange.Due > 0)
                {
                    await ExpireOpenPaymentsAsync(booking.Id, cancellation); // one top-up at a time
                    topUp = (await payments.RequestAsync(PaymentPurpose.BookingDeposit, booking.Id, depositChange.Due, $"Extra deposit for booking {booking.Reference}", cancellation)).Id;
                }

                if (depositChange.Refund > 0)
                {
                    await RefundAsync(booking, depositChange.Refund, cancellation);
                }
            }

            await db.SaveChangesAsync(cancellation);
            changed = booking;
            return true;
        }, ct);

        if (!done || changed is null)
        {
            return new ChangeOutcome(null, None, null, BookingRefusal.CapacityTaken, false);
        }

        if (moves)
        {
            await emails.SendChangedAsync(changed, ct);
            await floor.BookingsChangedAsync(ct);
        }

        return new ChangeOutcome(changed, depositChange, topUp, null, false);
    }

    public async Task<CancelOutcome?> CancelAsync(Guid bookingId, CancellationToken ct)
    {
        Booking? cancelled = null;
        var refund = 0m;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            (cancelled, refund) = (null, 0m);
            var booking = await LockAsync(bookingId, cancellation);
            if (!Changeable.Contains(booking.Status))
            {
                return false;
            }

            refund = DepositPolicy.RefundOnCancel(booking.DepositPaid, booking.DepositLockAt, time.GetUtcNow());
            booking.Status = BookingStatus.Cancelled;
            booking.PaymentDueBy = null;
            await db.SaveChangesAsync(cancellation);
            await claims.ReleaseAsync(booking.Id, cancellation);
            await ExpireOpenPaymentsAsync(booking.Id, cancellation);
            await RefundAsync(booking, refund, cancellation);
            cancelled = booking;
            return true;
        }, ct);

        if (cancelled is null)
        {
            return null;
        }

        await emails.SendCancellationAsync(cancelled, refund, ct);
        await floor.BookingsChangedAsync(ct); // freed capacity may let a Waitlist guest in (R23)
        return new CancelOutcome(cancelled, refund);
    }

    private static ChangeOutcome NotChangeable() => new(null, None, null, null, NotChangeable: true);

    private async Task<Booking> LockAsync(Guid bookingId, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        return await db.Bookings.FromSql($"SELECT * FROM bookings WHERE id = {bookingId} FOR UPDATE").SingleAsync(ct);
    }

    private Task<int> ExpireOpenPaymentsAsync(Guid bookingId, CancellationToken ct) =>
        db.Payments.Where(p => p.SubjectId == bookingId && p.Status == PaymentStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, PaymentStatus.Expired), ct);

    /// <summary>Refunds across the Booking's approved Deposit payments, newest first.</summary>
    private async Task RefundAsync(Booking booking, decimal amount, CancellationToken ct)
    {
        if (amount <= 0)
        {
            return;
        }

        var paid = await db.Payments.AsNoTracking()
            .Where(p => p.SubjectId == booking.Id && p.Purpose == PaymentPurpose.BookingDeposit && p.Status == PaymentStatus.Approved)
            .OrderByDescending(p => p.CreatedAt)
            .ToListAsync(ct);

        var remaining = amount;
        foreach (var payment in paid)
        {
            var share = Math.Min(remaining, payment.Amount - payment.RefundedAmount);
            await payments.RefundAsync(payment.Id, share, ct);
            remaining -= share;
            if (remaining <= 0)
            {
                break;
            }
        }

        booking.DepositPaid -= amount - remaining;
        await db.SaveChangesAsync(ct);
    }
}
