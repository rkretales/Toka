using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Payments;

/// <summary>Records payments in the database; the pay page plays the role of the provider.</summary>
public sealed class SimulatedPaymentProvider(TokaDbContext db, RestaurantSettingsReader settings, TimeProvider time) : IPaymentProvider
{
    public async Task<Payment> RequestAsync(PaymentPurpose purpose, Guid subjectId, decimal amount, string description, CancellationToken ct)
    {
        var payment = new Payment
        {
            Purpose = purpose,
            SubjectId = subjectId,
            Amount = amount,
            Currency = await settings.CurrencyAsync(ct),
            Description = description,
            Status = PaymentStatus.Pending,
            CreatedAt = time.GetUtcNow(),
        };
        db.Payments.Add(payment);
        await db.SaveChangesAsync(ct);
        return payment;
    }

    public async Task RefundAsync(Guid paymentId, decimal amount, CancellationToken ct)
    {
        if (amount <= 0)
        {
            return;
        }

        var payment = await db.Payments.SingleAsync(p => p.Id == paymentId, ct);
        if (payment.Status != PaymentStatus.Approved || payment.RefundedAmount + amount > payment.Amount)
        {
            throw new InvalidOperationException($"Payment {paymentId} cannot be refunded {amount}.");
        }

        payment.RefundedAmount += amount;
        await db.SaveChangesAsync(ct);
    }
}
