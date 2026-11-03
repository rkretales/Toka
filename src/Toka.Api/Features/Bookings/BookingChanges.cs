using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>What the guest wants to change; null fields stay as they are.</summary>
public sealed record BookingChange(DateOnly? Date, TimeOnly? Time, int? PartySize, string? Occasion, string? DietaryNotes, string? SeatingPreference);

public sealed record ChangeOutcome(Booking? Booking, DepositChange DepositChange, Guid? TopUpPaymentId, BookingRefusal? Refusal, bool NotChangeable);

public sealed record CancelOutcome(Booking Booking, decimal Refunded);

/// <summary>Changes and cancellations through the Manage Link, under the Cancellation Policy (R19, R20).</summary>
public sealed class BookingChanges(
    TokaDbContext db,
    BookingMaker maker,
    CapacityClaims claims,
    IPaymentProvider payments,
    BookingEmails emails,
    RestaurantClock clock,
    TimeProvider time)
{
    private static readonly BookingStatus[] Changeable = [BookingStatus.Confirmed, BookingStatus.PendingPayment];

    public async Task<ChangeOutcome> ChangeAsync(Booking booking, BookingChange change, CancellationToken ct)
    {
        var none = new DepositChange(0m, 0m);
        var now = time.GetUtcNow();
        if (!Changeable.Contains(booking.Status) || booking.StartsAt <= now)
        {
            return new ChangeOutcome(null, none, null, null, NotChangeable: true);
        }

        var local = await clock.LocalAsync(booking.StartsAt, ct);
        var date = change.Date ?? DateOnly.FromDateTime(local);
        var start = change.Time ?? TimeOnly.FromDateTime(local);
        var partySize = change.PartySize ?? booking.PartySize;
        var moves = date != DateOnly.FromDateTime(local) || start != TimeOnly.FromDateTime(local) || partySize != booking.PartySize;

        // A party-size change on an unpaid Booking would leave two payments open; pay first, then change.
        if (partySize != booking.PartySize && booking.Status == BookingStatus.PendingPayment)
        {
            return new ChangeOutcome(null, none, null, null, NotChangeable: true);
        }

        booking.Occasion = change.Occasion?.Trim() ?? booking.Occasion;
        booking.DietaryNotes = change.DietaryNotes?.Trim() ?? booking.DietaryNotes;
        booking.SeatingPreference = change.SeatingPreference?.Trim() ?? booking.SeatingPreference;
        if (!moves)
        {
            await db.SaveChangesAsync(ct);
            return new ChangeOutcome(booking, none, null, null, false);
        }

        var placed = await maker.PlaceAsync(booking.Area, date, start, partySize, booking.Allergies, booking.MadeByStaff, ct);
        if (placed.Refusal is { } refusal)
        {
            return new ChangeOutcome(null, none, null, refusal, false);
        }

        var depositChange = booking.Status == BookingStatus.Confirmed
            ? DepositPolicy.ChangeForPartySize(booking.Area, booking.DepositPaid, partySize, booking.DepositLockAt, now)
            : none;
        var (originalStart, originalEnd, originalSize) = (booking.StartsAt, booking.EndsAt, booking.PartySize);
        booking.StartsAt = placed.StartsAt;
        booking.EndsAt = placed.EndsAt;
        booking.PartySize = partySize;
        booking.DepositDue = DepositPolicy.For(booking.Area, partySize);
        booking.DepositLockAt = DepositPolicy.LockAfterMove(booking.DepositLockAt, placed.StartsAt, now);

        Guid? topUp = null;
        var moved = await db.InTransactionAsync(async (transaction, cancellation) =>
        {
            await claims.ReleaseAsync(booking.Id, cancellation);
            await db.SaveChangesAsync(cancellation);
            if (!await claims.ClaimAsync(booking, transaction, cancellation))
            {
                return false;
            }

            if (depositChange.Due > 0)
            {
                topUp = (await payments.RequestAsync(PaymentPurpose.BookingDeposit, booking.Id, depositChange.Due, $"Extra deposit for booking {booking.Reference}", cancellation)).Id;
            }

            if (depositChange.Refund > 0)
            {
                await RefundAsync(booking, depositChange.Refund, cancellation);
            }

            return true;
        }, ct);

        if (!moved)
        {
            (booking.StartsAt, booking.EndsAt, booking.PartySize) = (originalStart, originalEnd, originalSize);
            return new ChangeOutcome(null, none, null, BookingRefusal.CapacityTaken, false);
        }

        return new ChangeOutcome(booking, depositChange, topUp, null, false);
    }

    public async Task<CancelOutcome?> CancelAsync(Booking booking, CancellationToken ct)
    {
        if (!Changeable.Contains(booking.Status))
        {
            return null;
        }

        var refund = DepositPolicy.RefundOnCancel(booking.DepositPaid, booking.DepositLockAt, time.GetUtcNow());
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            booking.Status = BookingStatus.Cancelled;
            booking.PaymentDueBy = null;
            await db.SaveChangesAsync(cancellation);
            await claims.ReleaseAsync(booking.Id, cancellation);
            await db.Payments.Where(p => p.SubjectId == booking.Id && p.Status == PaymentStatus.Pending)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, PaymentStatus.Expired), cancellation);
            await RefundAsync(booking, refund, cancellation);
            return true;
        }, ct);

        await emails.SendCancellationAsync(booking, refund, ct);
        return new CancelOutcome(booking, refund);
    }

    /// <summary>Refunds across the Booking's approved Deposit payments, newest first.</summary>
    private async Task RefundAsync(Booking booking, decimal amount, CancellationToken ct)
    {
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
