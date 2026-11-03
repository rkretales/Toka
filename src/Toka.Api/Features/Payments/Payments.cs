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
    /// <summary>Random (v4), not time-ordered: the pay page is reached by this id alone.</summary>
    public Guid Id { get; init; } = Guid.NewGuid();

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

    /// <summary>Inside the approval transaction: record the payment against what it is for.</summary>
    Task<PaymentAcceptance> OnApprovedAsync(Payment payment, CancellationToken ct);

    /// <summary>After the approval has committed: side effects such as emails, which must not be repeated by a retry.</summary>
    Task AfterApprovedAsync(Payment payment, CancellationToken ct) => Task.CompletedTask;
}
