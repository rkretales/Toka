using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Payments;
using Toka.Api.Platform;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Catering;

/// <summary>The Deposit confirms the Event (R40), unless the Quote moved on or expired while the client was paying.</summary>
public sealed class CateringDepositHandler(TokaDbContext db, CateringQuotes quotes, CateringEmails emails, TimeProvider time) : IPaymentHandler
{
    public PaymentPurpose Purpose => PaymentPurpose.CateringDeposit;

    public async Task<PaymentAcceptance> OnApprovedAsync(Payment payment, CancellationToken ct)
    {
        var cateringEvent = (await quotes.LockAsync(payment.SubjectId, ct))!;
        var latest = (await quotes.LatestAsync(cateringEvent.Id, ct))!;
        var now = time.GetUtcNow();
        if (cateringEvent.DepositPaymentId != payment.Id || QuoteEndpoints.EffectiveStatus(cateringEvent, latest, now) != CateringStatus.Quoted)
        {
            return PaymentAcceptance.TooLate;
        }

        cateringEvent.Status = CateringStatus.Confirmed;
        cateringEvent.DepositPaid = payment.Amount;
        cateringEvent.ConfirmedAt = now;
        await db.SaveChangesAsync(ct);
        return PaymentAcceptance.Accepted;
    }

    public async Task AfterApprovedAsync(Payment payment, CancellationToken ct)
    {
        var cateringEvent = await db.CateringEvents.AsNoTracking().SingleAsync(e => e.Id == payment.SubjectId, ct);
        await emails.SendConfirmedAsync(cateringEvent, ct);
    }
}

/// <summary>The Balance: once what is paid covers the latest Version, the Event is BalancePaid.</summary>
public sealed class CateringBalanceHandler(TokaDbContext db, CateringQuotes quotes) : IPaymentHandler
{
    public PaymentPurpose Purpose => PaymentPurpose.CateringBalance;

    public async Task<PaymentAcceptance> OnApprovedAsync(Payment payment, CancellationToken ct)
    {
        var cateringEvent = (await quotes.LockAsync(payment.SubjectId, ct))!;
        var latest = (await quotes.LatestAsync(cateringEvent.Id, ct))!;
        if (cateringEvent.BalancePaymentId != payment.Id || cateringEvent.Status != CateringStatus.Confirmed || payment.Amount != latest.Gross - cateringEvent.Paid)
        {
            return PaymentAcceptance.TooLate;
        }

        cateringEvent.BalancePaid += payment.Amount;
        cateringEvent.BalancePaymentId = null;
        cateringEvent.Status = CateringStatus.BalancePaid;
        await db.SaveChangesAsync(ct);
        return PaymentAcceptance.Accepted;
    }
}

/// <summary>Records Quotes whose latest Version has expired (R39, R43) and drops their pending Deposit requests.</summary>
public sealed class QuoteExpiry(TokaDbContext db) : IExpiringHolds
{
    public async Task<int> ReleaseOverdueAsync(DateTimeOffset now, CancellationToken ct)
    {
        var expired = 0;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            var due = await db.CateringEvents
                .FromSql($"SELECT * FROM catering_events WHERE status = 'Quoted' FOR UPDATE SKIP LOCKED")
                .Where(e => !db.QuoteVersions.Any(v => v.EventId == e.Id && v.ExpiresAt > now))
                .Select(e => e.Id)
                .ToListAsync(cancellation);
            expired = due.Count;
            if (due.Count > 0)
            {
                await db.CateringEvents.Where(e => due.Contains(e.Id)).ExecuteUpdateAsync(s => s.SetProperty(e => e.Status, CateringStatus.Expired), cancellation);
                await db.Payments.Where(p => p.Purpose == PaymentPurpose.CateringDeposit && due.Contains(p.SubjectId) && p.Status == PaymentStatus.Pending)
                    .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, PaymentStatus.Expired), cancellation);
            }

            return true;
        }, ct);
        return expired;
    }
}
