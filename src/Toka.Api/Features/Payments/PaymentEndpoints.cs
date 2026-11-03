using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Payments;

/// <summary>The simulated provider's pay page API. A real provider would call back with a signed webhook instead.</summary>
public static class PaymentEndpoints
{
    public sealed record PaymentView(Guid Id, PaymentPurpose Purpose, Money Amount, Money Refunded, string Description, PaymentStatus Status, string? Method);

    public sealed record ApproveRequest([property: Required, RegularExpression("^(card|pay-by-bank)$")] string Method);

    public static IEndpointRouteBuilder MapPaymentEndpoints(this IEndpointRouteBuilder routes)
    {
        var payments = routes.MapGroup("/api/payments").WithTags("Payments (simulated)").AllowAnonymous();
        payments.MapGet("/{id:guid}", GetAsync);
        payments.MapPost("/{id:guid}/approve", ApproveAsync);
        payments.MapPost("/{id:guid}/decline", DeclineAsync);
        return routes;
    }

    private static async Task<IResult> GetAsync(Guid id, TokaDbContext db, CancellationToken ct) =>
        await db.Payments.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, ct) is { } payment
            ? TypedResults.Ok(ToView(payment))
            : NotFound();

    private static async Task<IResult> ApproveAsync(Guid id, ApproveRequest request, TokaDbContext db, IEnumerable<IPaymentHandler> handlers, TimeProvider time, CancellationToken ct)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        Payment? approved = null;
        var result = await strategy.ExecuteAsync(async cancellation =>
        {
            approved = null;
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
            // Lock the payment so a double click cannot approve it twice.
            var payment = await db.Payments.FromSql($"SELECT * FROM payments WHERE id = {id} FOR UPDATE").SingleOrDefaultAsync(cancellation);
            if (payment is null)
            {
                return NotFound();
            }

            switch (payment.Status)
            {
                case PaymentStatus.Approved:
                    return TypedResults.Ok(ToView(payment));
                case PaymentStatus.Expired:
                    return Expired();
            }

            var handler = handlers.Single(h => h.Purpose == payment.Purpose);
            if (await handler.OnApprovedAsync(payment, cancellation) == PaymentAcceptance.TooLate)
            {
                payment.Status = PaymentStatus.Expired;
                await db.SaveChangesAsync(cancellation);
                await transaction.CommitAsync(cancellation);
                return Expired();
            }

            payment.Status = PaymentStatus.Approved;
            payment.Method = request.Method;
            payment.CompletedAt = time.GetUtcNow();
            await db.SaveChangesAsync(cancellation);
            await transaction.CommitAsync(cancellation);
            approved = payment;
            return (IResult)TypedResults.Ok(ToView(payment));
        }, ct);

        if (approved is not null)
        {
            await handlers.Single(h => h.Purpose == approved.Purpose).AfterApprovedAsync(approved, ct);
        }

        return result;
    }

    private static async Task<IResult> DeclineAsync(Guid id, TokaDbContext db, CancellationToken ct)
    {
        var payment = await db.Payments.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (payment is null)
        {
            return NotFound();
        }

        if (payment.Status == PaymentStatus.Pending)
        {
            // A decline leaves the request open: the guest may try another card while the hold lasts.
            payment.Method = null;
            await db.SaveChangesAsync(ct);
        }

        return TypedResults.Ok(ToView(payment) with { Status = PaymentStatus.Declined });
    }

    private static PaymentView ToView(Payment p) =>
        new(p.Id, p.Purpose, new Money(p.Amount, p.Currency), new Money(p.RefundedAmount, p.Currency), p.Description, p.Status, p.Method);

    private static IResult NotFound() => Problems.NotFound("payment.not_found", "There is no payment with that id.");

    private static IResult Expired() => Problems.Conflict("payment.expired", "This payment request has expired. Please start again.");
}
