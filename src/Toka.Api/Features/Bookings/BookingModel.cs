using NpgsqlTypes;
using Toka.Api.Features.Menu;

namespace Toka.Api.Features.Bookings;

/// <summary>Something a Booking occupies: a Dining Room Table or a whole Tatami Room.</summary>
public sealed class Resource
{
    public Guid Id { get; init; }

    public required string Code { get; init; }

    public Area Area { get; init; }

    public int Seats { get; init; }

    /// <summary>Floor-plan position and size, in plan units (the room is 100 × 60).</summary>
    public int X { get; init; }

    public int Y { get; init; }

    public int Width { get; init; }

    public int Height { get; init; }
}

/// <summary>A Closure stored for a date: the whole day, or one Service.</summary>
public sealed class ClosureDay
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public DateOnly Date { get; init; }

    public string? Service { get; init; }

    public string Reason { get; init; } = "";
}

public enum BookingStatus
{
    PendingPayment,
    Confirmed,
    Arrived,
    Seated,
    Completed,
    Cancelled,
    NoShow,
    Lapsed,
}

/// <summary>A guest's reservation for a party in one Area at one time.</summary>
public sealed class Booking
{
    /// <summary>Statuses that hold capacity.</summary>
    public static readonly BookingStatus[] Holding = [BookingStatus.PendingPayment, BookingStatus.Confirmed, BookingStatus.Arrived, BookingStatus.Seated, BookingStatus.Completed];

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>A short code guests can read out on the phone, such as TK-7KQ2MN.</summary>
    public required string Reference { get; init; }

    public Area Area { get; init; }

    public DateTimeOffset StartsAt { get; set; }

    public DateTimeOffset EndsAt { get; set; }

    public int PartySize { get; set; }

    public BookingStatus Status { get; set; }

    public required string GuestName { get; set; }

    public required string GuestEmail { get; set; }

    public string GuestPhone { get; set; } = "";

    /// <summary>The language confirmations are sent in: en or ja.</summary>
    public string Language { get; set; } = "en";

    public string Occasion { get; set; } = "";

    public Allergens Allergies { get; set; }

    public string DietaryNotes { get; set; } = "";

    public string SeatingPreference { get; set; } = "";

    public string Notes { get; set; } = "";

    public bool MadeByStaff { get; init; }

    /// <summary>The Guest Profile this Booking belongs to (R27); null for an anonymous Walk-in.</summary>
    public Guid? GuestId { get; set; }

    /// <summary>The guest ticked "send me news" when booking.</summary>
    public bool MarketingConsent { get; set; }

    /// <summary>A Walk-in: seated by a host without a prior Booking (R26).</summary>
    public bool IsWalkIn { get; init; }

    public decimal DepositDue { get; set; }

    public decimal DepositPaid { get; set; }

    /// <summary>The Deposit Lock: from this moment the Deposit is no longer refundable (R19).</summary>
    public DateTimeOffset DepositLockAt { get; set; }

    public DateTimeOffset CreatedAt { get; init; }

    public DateTimeOffset? PaymentDueBy { get; set; }

    /// <summary>SHA-256 of the Manage Link token; the token itself is only ever sent to the guest.</summary>
    public string ManageTokenHash { get; set; } = "";

    /// <summary>The token encrypted with Data Protection, so a later email (after payment) can carry the link again.</summary>
    public string ProtectedManageToken { get; set; } = "";

    public Guid? DepositPaymentId { get; set; }
}

/// <summary>
/// A Booking holding a Table or Tatami Room for a time range. PostgreSQL refuses two overlapping
/// assignments of the same resource (ADR 0002), which is what makes double-booking impossible.
/// </summary>
public sealed class BookingAssignment
{
    public Guid BookingId { get; init; }

    public Guid ResourceId { get; init; }

    public NpgsqlRange<DateTime> Occupied { get; init; }
}

/// <summary>A Counter Seating on a date: the row Counter bookings lock while they count seats (ADR 0002).</summary>
public sealed class CounterSeating
{
    public DateTimeOffset StartsAt { get; init; }

    public const int Seats = 8;
}
