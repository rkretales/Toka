namespace Toka.Api.Features.Payments;

public enum PaymentPurpose
{
    BookingDeposit,
    Order,
    CateringDeposit,
    CateringBalance,
}

public enum PaymentStatus
{
    Pending,
    Approved,
    Declined,
    Expired,
}

/// <summary>A request for money from a guest, and what became of it. No real money moves (ADR 0009).</summary>
public sealed class Payment
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public PaymentPurpose Purpose { get; init; }

    /// <summary>The Booking, Order or Catering Event the money is for.</summary>
    public Guid SubjectId { get; init; }

    public decimal Amount { get; init; }

    public required string Currency { get; init; }

    public required string Description { get; init; }

    public PaymentStatus Status { get; set; }

    /// <summary>card or pay-by-bank, as chosen on the pay page.</summary>
    public string? Method { get; set; }

    public decimal RefundedAmount { get; set; }

    public DateTimeOffset CreatedAt { get; init; }

    public DateTimeOffset? CompletedAt { get; set; }
}

/// <summary>
/// The payment seam. The only adapter is simulated: it records the request and a local pay page
/// approves or declines it, the way a real provider's webhook would report back.
/// </summary>
public interface IPaymentProvider
{
    Task<Payment> RequestAsync(PaymentPurpose purpose, Guid subjectId, decimal amount, string description, CancellationToken ct);

    Task RefundAsync(Guid paymentId, decimal amount, CancellationToken ct);
}

/// <summary>What the feature that asked for a payment says when it is approved.</summary>
public enum PaymentAcceptance
{
    Accepted,
    TooLate,
}

/// <summary>Implemented by each feature that takes payments; told when its payment is approved.</summary>
public interface IPaymentHandler
{
    PaymentPurpose Purpose { get; }

    Task<PaymentAcceptance> OnApprovedAsync(Payment payment, CancellationToken ct);
}
