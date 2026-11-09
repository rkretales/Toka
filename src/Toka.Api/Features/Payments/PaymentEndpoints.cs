using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Payments;

/// <summary>The simulated provider's pay page API. A real provider would call back with a signed webhook instead.</summary>
public static class PaymentEndpoints
{
    public sealed record PaymentView(Guid Id, PaymentPurpose Purpose, Money Amount, Money Refunded, string Description, PaymentStatus Status, string? Method, PaymentFor? For = null);

    /// <summary>
    /// What a payment is for, in the restaurant's local date and time: enough for the pay page to say
    /// it wherever it is opened, without handing out the guest's manage or tracking link.
    /// </summary>
    public sealed record PaymentFor(string Reference, DateOnly Date, string Time, Area? Area, int? PartySize, FulfilmentMethod? Method, DateTimeOffset? RefundableUntil = null, DateTimeOffset? PayBy = null);

    public sealed record ApproveRequest([property: Required, RegularExpression("^(card|pay-by-bank)$")] string Method);

    public static IEndpointRouteBuilder MapPaymentEndpoints(this IEndpointRouteBuilder routes)
    {
        var payments = routes.MapGroup("/api/payments").WithTags("Payments (simulated)").AllowAnonymous();
        payments.MapGet("/{id:guid}", GetAsync);
        payments.MapPost("/{id:guid}/approve", ApproveAsync);
        payments.MapPost("/{id:guid}/decline", DeclineAsync);
        return routes;
    }

    private static async Task<IResult> GetAsync(Guid id, TokaDbContext db, RestaurantClock clock, CancellationToken ct) =>
        await db.Payments.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, ct) is { } payment
            ? TypedResults.Ok(ToView(payment) with { For = await ForAsync(payment, db, clock, ct) })
            : NotFound();

    private static async Task<PaymentFor?> ForAsync(Payment payment, TokaDbContext db, RestaurantClock clock, CancellationToken ct)
    {
        var zone = await clock.TimeZoneAsync(ct);
        (DateOnly Date, string Time) Local(DateTimeOffset instant)
        {
            var local = TimeZoneInfo.ConvertTime(instant, zone);
            return (DateOnly.FromDateTime(local.DateTime), local.ToString("HH:mm", CultureInfo.InvariantCulture));
        }

        switch (payment.Purpose)
        {
            case PaymentPurpose.BookingDeposit:
                var booking = await db.Bookings.AsNoTracking().SingleOrDefaultAsync(b => b.Id == payment.SubjectId, ct);
                if (booking is null) return null;
                var (bookedOn, bookedAt) = Local(booking.StartsAt);
                // The deposit comes back in full on cancelling before the lock (R19), so the pay page can say until when.
                // The table stays held only while the deposit is paid within its window, so the pay page says until when.
                return new PaymentFor(booking.Reference, bookedOn, bookedAt, booking.Area, booking.PartySize, null, booking.DepositLockAt, booking.PaymentDueBy);
            case PaymentPurpose.Order:
                var order = await db.Orders.AsNoTracking().SingleOrDefaultAsync(o => o.Id == payment.SubjectId, ct);
                if (order is null) return null;
                var (orderedFor, slot) = Local(order.SlotStartsAt);
                return new PaymentFor(order.Reference, orderedFor, slot, null, null, order.Method, PayBy: order.PaymentDueBy);
            default:
                var cateringEvent = await db.CateringEvents.AsNoTracking().SingleOrDefaultAsync(e => e.Id == payment.SubjectId, ct);
                return cateringEvent is null
                    ? null
                    : new PaymentFor(cateringEvent.Reference, cateringEvent.EventDate, cateringEvent.StartTime.ToString("HH:mm", CultureInfo.InvariantCulture), null, cateringEvent.Guests, null);
        }
    }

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
