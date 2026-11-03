using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Payments;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Catering;

public enum ChangeRefusal
{
    NotFound,
    WrongStatus,
    TooLate,
    GuestCountOutOfRange,
    ChangeByStaff,
    Started,
}

public sealed record ChangeOutcome(CateringEvent? Event, ChangeRefusal? Refusal, decimal Refunded = 0m, Payment? Payment = null);

/// <summary>
/// What a confirmed client can do through their Manage Link (R40–R42), and the staff status steps
/// (R43). Each runs under a row lock on the Event, so a payment approval and a change cannot interleave.
/// </summary>
public sealed class CateringChanges(TokaDbContext db, CateringQuotes quotes, IPaymentProvider payments, CateringEmails emails, TimeProvider time)
{
    /// <summary>Asks for the Balance: whatever the latest Version still needs after what has been paid.</summary>
    public Task<ChangeOutcome> RequestBalanceAsync(Guid eventId, CancellationToken ct) =>
        LockedAsync(eventId, async (e, latest, cancellation) =>
        {
            var balance = latest.Gross - e.Paid;
            if (e.Status != CateringStatus.Confirmed || balance <= 0)
            {
                return new ChangeOutcome(e, ChangeRefusal.WrongStatus);
            }

            var pending = e.BalancePaymentId is { } id
                ? await db.Payments.SingleOrDefaultAsync(p => p.Id == id && p.Status == PaymentStatus.Pending && p.Amount == balance, cancellation)
                : null;
            if (pending is null)
            {
                await quotes.ExpirePendingAsync(e.BalancePaymentId, cancellation);
                pending = await payments.RequestAsync(PaymentPurpose.CateringBalance, e.Id, balance, $"Catering balance {e.Reference}", cancellation);
                e.BalancePaymentId = pending.Id;
                await db.SaveChangesAsync(cancellation);
            }

            return new ChangeOutcome(e, null, Payment: pending);
        }, ct);

    /// <summary>R41: until 72 hours before, a new guest count re-prices as a new Version; overpayment is refunded.</summary>
    public async Task<ChangeOutcome> ChangeGuestsAsync(Guid eventId, int guests, CancellationToken ct)
    {
        var outcome = await LockedAsync(eventId, async (e, latest, cancellation) =>
        {
            if (e.Status is not (CateringStatus.Confirmed or CateringStatus.BalancePaid))
            {
                return new ChangeOutcome(e, ChangeRefusal.WrongStatus);
            }

            if (!CateringRules.CanChangeGuests(e.StartsAt, time.GetUtcNow()))
            {
                return new ChangeOutcome(e, ChangeRefusal.TooLate);
            }

            // One Package for the whole party scales with the count; a split (30 standard, 20 vegetarian) needs a person to re-quote.
            var packageLines = latest.Lines.Where(l => l.Kind == Sales.SaleLineKind.CateringPackage).ToList();
            if (packageLines.Count != 1 || packageLines[0].Quantity != e.Guests)
            {
                return new ChangeOutcome(e, ChangeRefusal.ChangeByStaff);
            }

            var packageMinimum = await db.CateringPackages.Where(p => p.Id == packageLines[0].ItemId).Select(p => (int?)p.MinGuests).SingleOrDefaultAsync(cancellation) ?? CateringRules.MinGuests;
            if (guests < Math.Max(CateringRules.MinGuests, packageMinimum) || guests > CateringRules.MaxGuests)
            {
                return new ChangeOutcome(e, ChangeRefusal.GuestCountOutOfRange);
            }

            await quotes.ExpirePendingAsync(e.BalancePaymentId, cancellation);
            e.BalancePaymentId = null;
            var version = await quotes.RepriceForGuestsAsync(e, latest, guests, cancellation);

            // The Deposit is kept (R41); only a paid Balance can come back.
            var refund = Math.Min(Math.Max(e.Paid - version.Gross, 0m), e.BalancePaid);
            if (refund > 0)
            {
                await RefundAsync(e, refund, cancellation);
                e.BalancePaid -= refund;
            }

            // Paid in full (even by the Deposit alone, after a big drop) means BalancePaid; otherwise a Balance is due.
            e.Status = e.Paid >= version.Gross ? CateringStatus.BalancePaid : CateringStatus.Confirmed;
            if (e.Status == CateringStatus.Confirmed)
            {
                e.BalanceReminderSentAt = null; // a Balance due again earns a reminder again
            }
            await db.SaveChangesAsync(cancellation);
            return new ChangeOutcome(e, null, refund);
        }, ct);

        if (outcome.Refusal is null)
        {
            await emails.SendChangedAsync(outcome.Event!, outcome.Refunded, ct);
        }

        return outcome;
    }

    /// <summary>R42: more than 14 days out the Deposit comes back; later it is forfeited. A paid Balance always comes back.</summary>
    public async Task<ChangeOutcome> CancelAsync(Guid eventId, bool byStaff, CancellationToken ct)
    {
        var outcome = await LockedAsync(eventId, async (e, _, cancellation) =>
        {
            if (!CateringTransitions.Allowed(e.Status, CateringStatus.Cancelled))
            {
                return new ChangeOutcome(e, ChangeRefusal.WrongStatus);
            }

            if (!byStaff && !CateringRules.GuestCanCancel(e.StartsAt, time.GetUtcNow()))
            {
                return new ChangeOutcome(e, ChangeRefusal.Started);
            }

            var refund = CateringRules.CancellationRefund(e.DepositPaid, e.BalancePaid, e.StartsAt, time.GetUtcNow());
            await RefundAsync(e, refund, cancellation);
            await quotes.ExpirePendingAsync(e.DepositPaid == 0 ? e.DepositPaymentId : null, cancellation);
            await quotes.ExpirePendingAsync(e.BalancePaymentId, cancellation);
            e.BalancePaymentId = null;
            e.Status = CateringStatus.Cancelled;
            e.CancelledAt = time.GetUtcNow();
            await db.SaveChangesAsync(cancellation);
            return new ChangeOutcome(e, null, refund);
        }, ct);

        if (outcome.Refusal is null)
        {
            await emails.SendCancelledAsync(outcome.Event!, outcome.Refunded, ct);
        }

        return outcome;
    }

    /// <summary>The kitchen's steps after payment: Delivered, then Completed (R43).</summary>
    public Task<ChangeOutcome> MoveAsync(Guid eventId, CateringStatus to, CancellationToken ct) =>
        LockedAsync(eventId, async (e, _, cancellation) =>
        {
            if (to is not (CateringStatus.Delivered or CateringStatus.Completed) || !CateringTransitions.Allowed(e.Status, to))
            {
                return new ChangeOutcome(e, ChangeRefusal.WrongStatus);
            }

            e.Status = to;
            await db.SaveChangesAsync(cancellation);
            return new ChangeOutcome(e, null);
        }, ct);

    private async Task<ChangeOutcome> LockedAsync(Guid eventId, Func<CateringEvent, QuoteVersion, CancellationToken, Task<ChangeOutcome>> change, CancellationToken ct)
    {
        ChangeOutcome? outcome = null;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            var e = await quotes.LockAsync(eventId, cancellation);
            var latest = e is null ? null : await quotes.LatestAsync(e.Id, cancellation);
            if (e is null || latest is null)
            {
                outcome = new ChangeOutcome(null, ChangeRefusal.NotFound);
                return false;
            }

            outcome = await change(e, latest, cancellation);
            return outcome.Refusal is null;
        }, ct);
        return outcome!;
    }

    /// <summary>Refunds from the Event's approved payments, newest first, so a Balance goes back before the Deposit.</summary>
    private async Task RefundAsync(CateringEvent e, decimal amount, CancellationToken ct)
    {
        var paid = await db.Payments.AsNoTracking()
            .Where(p => p.SubjectId == e.Id && p.Status == PaymentStatus.Approved && (p.Purpose == PaymentPurpose.CateringDeposit || p.Purpose == PaymentPurpose.CateringBalance))
            .OrderByDescending(p => p.CompletedAt)
            .ToListAsync(ct);
        var left = amount;
        foreach (var payment in paid)
        {
            var part = Math.Min(left, payment.Amount - payment.RefundedAmount);
            if (part > 0)
            {
                await payments.RefundAsync(payment.Id, part, ct);
                left -= part;
            }
        }

        e.Refunded += amount - left;
    }
}
