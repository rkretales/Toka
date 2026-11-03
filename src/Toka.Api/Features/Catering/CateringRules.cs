namespace Toka.Api.Features.Catering;

public enum CateringStatus
{
    Enquiry,
    Quoted,
    Confirmed,
    BalancePaid,
    Delivered,
    Completed,
    Cancelled,
    Expired,
}

public enum EnquiryRefusal
{
    TooSoon,
    TooFewGuests,
    TooManyGuests,
}

/// <summary>The catering rules (R38–R42) as plain arithmetic on dates and amounts.</summary>
public static class CateringRules
{
    public const int MinDaysAhead = 5;
    public const int MinGuests = 10;
    public const int MaxGuests = 300;
    public const decimal DepositPercent = 30m;
    public const int BalanceDueDaysBefore = 7;
    public const int RefundableDaysBefore = 14;

    public static readonly TimeSpan QuoteValidFor = TimeSpan.FromDays(14);
    public static readonly TimeSpan GuestChangesCloseBefore = TimeSpan.FromHours(72);

    /// <summary>How long a Manage Link keeps working after the event, as for Bookings (ADR 0006).</summary>
    public static readonly TimeSpan LinkValidAfterEvent = TimeSpan.FromDays(7);

    public static EnquiryRefusal? CheckEnquiry(DateOnly eventDate, int guests, DateOnly today) =>
        eventDate < today.AddDays(MinDaysAhead) ? EnquiryRefusal.TooSoon
        : guests < MinGuests ? EnquiryRefusal.TooFewGuests
        : guests > MaxGuests ? EnquiryRefusal.TooManyGuests
        : null;

    public static decimal Deposit(decimal quoteTotal) => Math.Round(quoteTotal * DepositPercent / 100m, 2, MidpointRounding.AwayFromZero);

    public const int ReminderDaysBeforeDue = 3;

    public static DateOnly BalanceDueOn(DateOnly eventDate) => eventDate.AddDays(-BalanceDueDaysBefore);

    /// <summary>The client is reminded three days before the Balance is due.</summary>
    public static DateOnly BalanceReminderOn(DateOnly eventDate) => BalanceDueOn(eventDate).AddDays(-ReminderDaysBeforeDue);

    /// <summary>Confirmed but unpaid after the due date: staff should chase it.</summary>
    public static bool IsBalanceOverdue(CateringStatus status, DateOnly eventDate, DateOnly today) =>
        status == CateringStatus.Confirmed && today > BalanceDueOn(eventDate);

    /// <summary>14 days after sending, but never past the 72-hour point: a Quote cannot be accepted after changes close.</summary>
    public static DateTimeOffset QuoteExpiresAt(DateTimeOffset sentAt, DateTimeOffset eventStart) =>
        sentAt + QuoteValidFor < eventStart - GuestChangesCloseBefore ? sentAt + QuoteValidFor : eventStart - GuestChangesCloseBefore;

    /// <summary>No new Quote Version goes out once guest changes have closed.</summary>
    public static bool CanQuote(DateTimeOffset eventStart, DateTimeOffset now) => now < eventStart - GuestChangesCloseBefore;

    public static bool CanChangeGuests(DateTimeOffset eventStart, DateTimeOffset now) => now <= eventStart - GuestChangesCloseBefore;

    /// <summary>A client can cancel until the event starts; after that it is the kitchen's to close.</summary>
    public static bool GuestCanCancel(DateTimeOffset eventStart, DateTimeOffset now) => now < eventStart;

    /// <summary>R42: the Deposit comes back only more than 14 days out; a paid Balance always does.</summary>
    public static decimal CancellationRefund(decimal depositPaid, decimal balancePaid, DateTimeOffset eventStart, DateTimeOffset now) =>
        balancePaid + (now < eventStart - TimeSpan.FromDays(RefundableDaysBefore) ? depositPaid : 0m);
}

/// <summary>R43: Enquiry → Quoted → Confirmed ⇄ BalancePaid → Delivered → Completed; cancel before Delivered; Quoted ⇄ Expired.</summary>
public static class CateringTransitions
{
    public static bool Allowed(CateringStatus from, CateringStatus to) => (from, to) switch
    {
        (CateringStatus.Enquiry or CateringStatus.Expired or CateringStatus.Quoted, CateringStatus.Quoted) => true,
        (CateringStatus.Quoted, CateringStatus.Confirmed or CateringStatus.Expired) => true,
        (CateringStatus.Confirmed, CateringStatus.BalancePaid) => true,
        (CateringStatus.BalancePaid, CateringStatus.Confirmed) => true, // more guests: a Balance is due again (R41)
        (CateringStatus.BalancePaid, CateringStatus.Delivered) => true,
        (CateringStatus.Delivered, CateringStatus.Completed) => true,
        (CateringStatus.Enquiry or CateringStatus.Quoted or CateringStatus.Expired or CateringStatus.Confirmed or CateringStatus.BalancePaid, CateringStatus.Cancelled) => true,
        _ => false,
    };
}
