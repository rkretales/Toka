using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using Toka.Api.Common;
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
    bool ByStaff);

/// <summary>Why a Booking was not made.</summary>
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

/// <summary>
/// Makes a Booking: checks the rules, then claims capacity inside one transaction. Tables and Tatami
/// Rooms are claimed by inserting assignments that the exclusion constraint may refuse; Counter
/// seats are counted while the Seating row is locked (ADR 0002).
/// </summary>
public sealed class BookingMaker(TokaDbContext db, Availability availability, RestaurantClock clock, IPaymentProvider payments, TimeProvider time)
{
    /// <summary>How long an unpaid Booking holds its capacity (R18).</summary>
    public static readonly TimeSpan PaymentWindow = TimeSpan.FromMinutes(15);

    private const string ReferenceAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public async Task<BookingOutcome> MakeAsync(BookingDraft draft, CancellationToken ct)
    {
        var schedule = await availability.ScheduleAsync(draft.Date, ct);
        var slot = schedule.FindSlot(draft.Date, draft.Time, draft.Area);
        if (slot is null)
        {
            return BookingOutcome.Refused(BookingRefusal.NotAStartTime);
        }

        var startsAt = Availability.ToInstant(draft.Date, draft.Time, await clock.TimeZoneAsync(ct));
        var now = time.GetUtcNow();
        var broken = BookingRules.Check(new BookingRequestFacts(draft.Area, draft.PartySize, startsAt, draft.Allergies, draft.ByStaff), now);
        if (broken.Count > 0)
        {
            return BookingOutcome.Refused(ToRefusal(broken[0]));
        }

        var deposit = DepositPolicy.For(draft.Area, draft.PartySize);
        var (manageToken, manageTokenHash) = ManageTokens.Issue();
        var booking = new Booking
        {
            Reference = NewReference(),
            Area = draft.Area,
            StartsAt = startsAt,
            EndsAt = startsAt + slot.Length,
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
            DepositLockAt = DepositPolicy.LockFor(startsAt),
            PaymentDueBy = deposit > 0 ? now + PaymentWindow : null,
            CreatedAt = now,
            ManageTokenHash = manageTokenHash,
        };

        // Aspire turns on connection-retry; a transaction must then run as one retriable unit.
        var strategy = db.Database.CreateExecutionStrategy();
        var claimed = await strategy.ExecuteAsync(async cancellation =>
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
            db.Bookings.Add(booking);
            await db.SaveChangesAsync(cancellation);

            var ok = draft.Area == Area.Counter
                ? await ClaimCounterSeatsAsync(booking, cancellation)
                : await ClaimResourcesAsync(booking, transaction, cancellation);
            if (ok)
            {
                if (deposit > 0)
                {
                    var payment = await payments.RequestAsync(PaymentPurpose.BookingDeposit, booking.Id, deposit, $"Deposit for booking {booking.Reference}", cancellation);
                    booking.DepositPaymentId = payment.Id;
                    await db.SaveChangesAsync(cancellation);
                }

                await transaction.CommitAsync(cancellation);
            }
            else
            {
                await transaction.RollbackAsync(cancellation);
                db.ChangeTracker.Clear();
            }

            return ok;
        }, ct);

        return claimed ? BookingOutcome.Made(booking, manageToken) : BookingOutcome.Refused(BookingRefusal.CapacityTaken);
    }

    /// <summary>Counter: lock the Seating row, then count; concurrent bookings queue behind the lock.</summary>
    private async Task<bool> ClaimCounterSeatsAsync(Booking booking, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO counter_seatings (starts_at) VALUES ({booking.StartsAt}) ON CONFLICT DO NOTHING", ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM counter_seatings WHERE starts_at = {booking.StartsAt} FOR UPDATE", ct);
        var taken = await db.Bookings
            .Where(b => b.Area == Area.Counter && b.StartsAt == booking.StartsAt && b.Id != booking.Id && Booking.Holding.Contains(b.Status))
            .SumAsync(b => b.PartySize, ct);
        return taken + booking.PartySize <= CounterSeating.Seats;
    }

    /// <summary>
    /// Tables and Tatami Rooms: try the smallest that fits first; the exclusion constraint refuses one
    /// already taken, and a savepoint lets us try the next. A host's large party takes several Tables.
    /// </summary>
    private async Task<bool> ClaimResourcesAsync(Booking booking, Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction transaction, CancellationToken ct)
    {
        var occupied = new NpgsqlRange<DateTime>(booking.StartsAt.UtcDateTime, true, booking.EndsAt.UtcDateTime, false);
        var resources = await db.Resources.AsNoTracking().Where(r => r.Area == booking.Area).ToListAsync(ct);

        var single = resources.Where(r => r.Seats >= booking.PartySize).OrderBy(r => r.Seats).ThenBy(r => r.Code).ToList();
        foreach (var resource in single)
        {
            if (await TryAssignAsync(booking, resource, occupied, transaction, ct))
            {
                return true;
            }
        }

        if (!booking.MadeByStaff || booking.Area != Area.DiningRoom)
        {
            return false;
        }

        // Hosts combine Tables for parties larger than any one Table, largest Tables first.
        var seated = 0;
        foreach (var resource in resources.OrderByDescending(r => r.Seats).ThenBy(r => r.Code))
        {
            if (seated >= booking.PartySize)
            {
                break;
            }

            if (await TryAssignAsync(booking, resource, occupied, transaction, ct))
            {
                seated += resource.Seats;
            }
        }

        return seated >= booking.PartySize;
    }

    private async Task<bool> TryAssignAsync(
        Booking booking, Resource resource, NpgsqlRange<DateTime> occupied, Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction transaction, CancellationToken ct)
    {
        var savepoint = $"assign_{resource.Code}";
        await transaction.CreateSavepointAsync(savepoint, ct);
        var assignment = new BookingAssignment { BookingId = booking.Id, ResourceId = resource.Id, Occupied = occupied };
        db.BookingAssignments.Add(assignment);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation })
        {
            await transaction.RollbackToSavepointAsync(savepoint, ct);
            db.Entry(assignment).State = EntityState.Detached;
            return false;
        }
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

    private static string NewReference() =>
        "TK-" + string.Create(4, 0, (chars, _) =>
        {
            for (var i = 0; i < chars.Length; i++)
            {
                chars[i] = ReferenceAlphabet[RandomNumberGenerator.GetInt32(ReferenceAlphabet.Length)];
            }
        });
}
