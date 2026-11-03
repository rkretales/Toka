using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Payments;
using Toka.Api.Platform;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Ordering;

/// <summary>Payment for an Order places it, unless its hold has lapsed (R37). Runs inside the approval transaction.</summary>
public sealed class OrderPaymentHandler(TokaDbContext db, IKitchenNotifier kitchen, TimeProvider time) : IPaymentHandler
{
    public PaymentPurpose Purpose => PaymentPurpose.Order;

    public async Task<PaymentAcceptance> OnApprovedAsync(Payment payment, CancellationToken ct)
    {
        var order = await db.Orders.FromSql($"SELECT * FROM orders WHERE id = {payment.SubjectId} FOR UPDATE").SingleAsync(ct);
        if (order.Status != OrderStatus.PendingPayment || time.GetUtcNow() > order.PaymentDueBy)
        {
            await OrderLapses.LapseAsync(db, [order.Id], ct);
            return PaymentAcceptance.TooLate;
        }

        order.Status = OrderStatus.Placed;
        order.PlacedAt = time.GetUtcNow();
        order.PaymentDueBy = null;
        await db.SaveChangesAsync(ct);
        return PaymentAcceptance.Accepted;
    }

    public Task AfterApprovedAsync(Payment payment, CancellationToken ct) => kitchen.OrderChangedAsync(payment.SubjectId, ct);
}

/// <summary>Releases Orders whose payment did not arrive in time, freeing their slot place.</summary>
public sealed class OrderLapses(TokaDbContext db) : IExpiringHolds
{
    public async Task<int> ReleaseOverdueAsync(DateTimeOffset now, CancellationToken ct)
    {
        var lapsed = 0;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            var overdue = await db.Orders
                .FromSql($"SELECT * FROM orders WHERE status = 'PendingPayment' AND payment_due_by < {now} FOR UPDATE SKIP LOCKED")
                .Select(o => o.Id)
                .ToListAsync(cancellation);
            lapsed = overdue.Count;
            if (overdue.Count > 0)
            {
                await LapseAsync(db, overdue, cancellation);
            }

            return true;
        }, ct);
        return lapsed;
    }

    public static async Task LapseAsync(TokaDbContext db, IReadOnlyCollection<Guid> orderIds, CancellationToken ct)
    {
        await db.Orders.Where(o => orderIds.Contains(o.Id) && o.Status == OrderStatus.PendingPayment)
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrderStatus.Lapsed).SetProperty(o => o.PaymentDueBy, (DateTimeOffset?)null), ct);
        await db.Payments.Where(p => p.Purpose == PaymentPurpose.Order && orderIds.Contains(p.SubjectId) && p.Status == PaymentStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, PaymentStatus.Expired), ct);
    }
}
