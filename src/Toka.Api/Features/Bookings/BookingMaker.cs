using System.Security.Cryptography;
using Toka.Api.Common;
using Toka.Api.Features.Guests;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>What a guest or host asks for.</summary>
public sealed record BookingDraft(
    Area Area,
    DateOnly Date,
    TimeOnly Time,
    int PartySize,
    string GuestName,
    string GuestEmail,
    string GuestPhone,
    string Language,
    string Occasion,
    Allergens Allergies,
    string DietaryNotes,
    string SeatingPreference,
    string Notes,
    bool ByStaff,
    bool MarketingConsent = false);

/// <summary>Why a Booking was not made or changed.</summary>
public enum BookingRefusal
{
    NotAStartTime,
    InThePast,
    TooLate,
    TooFarAhead,
    PartySize,
    CounterAllergy,
    CapacityTaken,
}

public sealed record BookingOutcome(Booking? Booking, string? ManageToken, BookingRefusal? Refusal)
{
    public static BookingOutcome Made(Booking booking, string manageToken) => new(booking, manageToken, null);

    public static BookingOutcome Refused(BookingRefusal refusal) => new(null, null, refusal);
}

/// <summary>Makes a Booking: checks the rules, then claims capacity and requests any Deposit in one transaction.</summary>
public sealed class BookingMaker(
    TokaDbContext db,
    Availability availability,
    RestaurantClock clock,
    CapacityClaims claims,
    IPaymentProvider payments,
    BookingEmails emails,
    IFloorNotifier floor,
    GuestBook guests,
    TimeProvider time)
{
    /// <summary>How long an unpaid Booking holds its capacity (R18).</summary>
    public static readonly TimeSpan PaymentWindow = TimeSpan.FromMinutes(15);

    private const string ReferenceAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public async Task<BookingOutcome> MakeAsync(BookingDraft draft, CancellationToken ct)
    {
        var placed = await PlaceAsync(draft.Area, draft.Date, draft.Time, draft.PartySize, draft.Allergies, draft.ByStaff, ct);
        if (placed.Refusal is { } refusal)
        {
            return BookingOutcome.Refused(refusal);
        }

        var now = time.GetUtcNow();
        var deposit = DepositPolicy.For(draft.Area, draft.PartySize);
        var (manageToken, manageTokenHash) = ManageTokens.Issue();
        var booking = new Booking
        {
            Reference = NewReference(),
            Area = draft.Area,
            StartsAt = placed.StartsAt,
            EndsAt = placed.EndsAt,
            PartySize = draft.PartySize,
            Status = deposit > 0 ? BookingStatus.PendingPayment : BookingStatus.Confirmed,
            GuestName = draft.GuestName,
            GuestEmail = draft.GuestEmail,
            GuestPhone = draft.GuestPhone,
            Language = draft.Language,
            Occasion = draft.Occasion,
            Allergies = draft.Allergies,
            DietaryNotes = draft.DietaryNotes,
            SeatingPreference = draft.SeatingPreference,
            Notes = draft.Notes,
            MadeByStaff = draft.ByStaff,
            DepositDue = deposit,
            DepositLockAt = DepositPolicy.LockFor(placed.StartsAt),
            PaymentDueBy = deposit > 0 ? now + PaymentWindow : null,
            CreatedAt = now,
            ManageTokenHash = manageTokenHash,
            ProtectedManageToken = emails.Protect(manageToken),
            MarketingConsent = draft.MarketingConsent,
        };

        var claimed = await db.InTransactionAsync(async (transaction, cancellation) =>
        {
            db.ChangeTracker.Clear();
            booking.GuestId = await guests.AttachAsync(
                new GuestContact(draft.GuestEmail, draft.GuestName, draft.GuestPhone, draft.Language, draft.Allergies, draft.MarketingConsent), cancellation);
            db.Bookings.Add(booking);
            await db.SaveChangesAsync(cancellation);
            if (!await claims.ClaimAsync(booking, transaction, cancellation))
            {
                return false;
            }

            if (deposit > 0)
            {
                var payment = await payments.RequestAsync(PaymentPurpose.BookingDeposit, booking.Id, deposit, $"Deposit for booking {booking.Reference}", cancellation);
                booking.DepositPaymentId = payment.Id;
                await db.SaveChangesAsync(cancellation);
            }

            return true;
        }, ct);

        if (!claimed)
        {
            return BookingOutcome.Refused(BookingRefusal.CapacityTaken);
        }

        if (booking.Status == BookingStatus.Confirmed)
        {
            await emails.SendConfirmationAsync(booking, ct);
        }

        await floor.BookingsChangedAsync(ct);
        return BookingOutcome.Made(booking, manageToken);
    }

    public sealed record Placement(DateTimeOffset StartsAt, DateTimeOffset EndsAt, BookingRefusal? Refusal);

    /// <summary>Where a Booking would sit in time, or why it cannot: shared by making and changing Bookings.</summary>
    public async Task<Placement> PlaceAsync(Area area, DateOnly date, TimeOnly start, int partySize, Allergens allergies, bool byStaff, CancellationToken ct)
    {
        var schedule = await availability.ScheduleAsync(date, ct);
        var slot = schedule.FindSlot(date, start, area);
        if (slot is null)
        {
            return new Placement(default, default, BookingRefusal.NotAStartTime);
        }

        var startsAt = Availability.ToInstant(date, start, await clock.TimeZoneAsync(ct));
        var broken = BookingRules.Check(new BookingRequestFacts(area, partySize, startsAt, allergies, byStaff), time.GetUtcNow());
        return new Placement(startsAt, startsAt + slot.Length, broken.Count > 0 ? ToRefusal(broken[0]) : null);
    }

    private static BookingRefusal ToRefusal(BookingRule rule) => rule switch
    {
        BookingRule.InThePast => BookingRefusal.InThePast,
        BookingRule.TooLate => BookingRefusal.TooLate,
        BookingRule.TooFarAhead => BookingRefusal.TooFarAhead,
        BookingRule.PartySize => BookingRefusal.PartySize,
        BookingRule.CounterAllergy => BookingRefusal.CounterAllergy,
        _ => throw new ArgumentOutOfRangeException(nameof(rule)),
    };

    public static string NewReference() =>
        "TK-" + string.Create(4, 0, (chars, _) =>
        {
            for (var i = 0; i < chars.Length; i++)
            {
                chars[i] = ReferenceAlphabet[RandomNumberGenerator.GetInt32(ReferenceAlphabet.Length)];
            }
        });
}
