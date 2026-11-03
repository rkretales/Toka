using System.ComponentModel.DataAnnotations;
using Toka.Api.Common;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Bookings;

public static class BookingEndpoints
{
    public sealed record GuestDto(
        [property: Required, StringLength(120)] string Name,
        [property: Required, EmailAddress, StringLength(254)] string Email,
        [property: StringLength(40)] string? Phone);

    public sealed record BookingRequest(
        [property: Required] string Area,
        DateOnly Date,
        [property: Required, RegularExpression(@"^\d{2}:\d{2}$")] string Time,
        [property: Range(1, 12)] int PartySize,
        [property: Required] GuestDto Guest,
        [property: RegularExpression("^(en|ja)$")] string? Language,
        [property: StringLength(60)] string? Occasion,
        string[]? Allergies,
        [property: StringLength(500)] string? DietaryNotes,
        [property: StringLength(200)] string? SeatingPreference,
        [property: StringLength(1000)] string? Notes,
        bool MarketingConsent = false);

    public sealed record BookingResponse(
        Guid Id,
        string Reference,
        Area Area,
        BookingStatus Status,
        DateTimeOffset StartsAt,
        int PartySize,
        Money DepositDue,
        string? ManageToken,
        Guid? PaymentId,
        IReadOnlyList<string> Warnings);

    public static IEndpointRouteBuilder MapBookingEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapPost("/api/bookings", CreateAsync).WithTags("Bookings").AllowAnonymous();
        routes.MapGet("/api/bookings/manage/{token}", GetManagedAsync).WithTags("Bookings").AllowAnonymous();
        routes.MapPatch("/api/bookings/manage/{token}", ChangeAsync).WithTags("Bookings").AllowAnonymous();
        routes.MapDelete("/api/bookings/manage/{token}", CancelAsync).WithTags("Bookings").AllowAnonymous();
        return routes;
    }

    private static async Task<IResult> CreateAsync(BookingRequest request, HttpContext http, BookingMaker maker, RestaurantSettingsReader settings, DuplicateBookings duplicates, CancellationToken ct)
    {
        if (!AreaCodes.TryParse(request.Area, out var area))
        {
            return Problems.Validation("area", "Use dining-room, counter or tatami-room.");
        }

        if (!MenuCodes.TryParseAllergens(request.Allergies ?? [], out var allergies, out _))
        {
            return Problems.Validation("allergies", "Use the names of the 14 allergens.");
        }

        var byStaff = http.User.IsInRole(StaffRoles.Manager) || http.User.IsInRole(StaffRoles.Host);
        if (!TimeOnly.TryParseExact(request.Time, "HH:mm", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var startTime))
        {
            return Problems.Validation("time", "Use a time such as 19:30.");
        }

        var draft = new BookingDraft(
            area,
            request.Date,
            startTime,
            request.PartySize,
            request.Guest.Name.Trim(),
            request.Guest.Email.Trim(),
            request.Guest.Phone?.Trim() ?? "",
            request.Language ?? "en",
            request.Occasion?.Trim() ?? "",
            allergies,
            request.DietaryNotes?.Trim() ?? "",
            request.SeatingPreference?.Trim() ?? "",
            request.Notes?.Trim() ?? "",
            byStaff,
            request.MarketingConsent);

        var outcome = await maker.MakeAsync(draft, ct);
        if (outcome.Booking is not { } booking)
        {
            return Refused(outcome.Refusal!.Value);
        }

        var currency = await settings.CurrencyAsync(ct);
        // R24: hosts are warned, not blocked; guests are not told about other people's bookings.
        IReadOnlyList<string> warnings = byStaff && await duplicates.SameGuestSameDayAsync(booking, ct) ? ["same-guest-same-day"] : [];
        return TypedResults.Created((string?)null, new BookingResponse(
            booking.Id, booking.Reference, booking.Area, booking.Status, booking.StartsAt, booking.PartySize,
            new Money(booking.DepositDue, currency), outcome.ManageToken, booking.DepositPaymentId, warnings));
    }

    public sealed record ManagedBooking(
        string Reference,
        Area Area,
        BookingStatus Status,
        DateTimeOffset StartsAt,
        DateOnly LocalDate,
        string LocalTime,
        int PartySize,
        string GuestName,
        string Occasion,
        IReadOnlyList<string> Allergies,
        string DietaryNotes,
        string SeatingPreference,
        Money DepositDue,
        Money DepositPaid,
        DateTimeOffset DepositLockAt,
        Guid? PaymentId);

    public sealed record ChangeRequest(
        DateOnly? Date,
        [property: RegularExpression(@"^\d{2}:\d{2}$")] string? Time,
        [property: Range(1, 12)] int? PartySize,
        [property: StringLength(60)] string? Occasion,
        [property: StringLength(500)] string? DietaryNotes,
        [property: StringLength(200)] string? SeatingPreference);

    public sealed record DepositChangeResponse(Money Due, Money Refund);

    public sealed record ChangeResponse(BookingStatus Status, DateTimeOffset StartsAt, int PartySize, DepositChangeResponse DepositChange, Guid? PaymentId);

    public sealed record CancelResponse(BookingStatus Status, Money Refunded);

    private static async Task<IResult> ChangeAsync(string token, ChangeRequest request, ManagedBookings managed, BookingChanges changes, RestaurantSettingsReader settings, CancellationToken ct)
    {
        if (await managed.FindAsync(token, ct) is not { } booking)
        {
            return ManagedBookings.NotFound();
        }

        TimeOnly? time = null;
        if (request.Time is not null)
        {
            if (!TimeOnly.TryParseExact(request.Time, "HH:mm", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var parsed))
            {
                return Problems.Validation("time", "Use a time such as 19:30.");
            }

            time = parsed;
        }

        var outcome = await changes.ChangeAsync(booking.Id, new BookingChange(request.Date, time, request.PartySize, request.Occasion, request.DietaryNotes, request.SeatingPreference), ct);
        if (outcome.NotChangeable)
        {
            return Problems.Conflict("booking.not_changeable", "This booking can no longer be changed online. Please call us.");
        }

        if (outcome.Booking is not { } changed)
        {
            return Refused(outcome.Refusal!.Value);
        }

        var currency = await settings.CurrencyAsync(ct);
        return TypedResults.Ok(new ChangeResponse(changed.Status, changed.StartsAt, changed.PartySize,
            new DepositChangeResponse(new Money(outcome.DepositChange.Due, currency), new Money(outcome.DepositChange.Refund, currency)), outcome.TopUpPaymentId));
    }

    private static async Task<IResult> CancelAsync(string token, ManagedBookings managed, BookingChanges changes, RestaurantSettingsReader settings, CancellationToken ct)
    {
        if (await managed.FindAsync(token, ct) is not { } booking)
        {
            return ManagedBookings.NotFound();
        }

        if (await changes.CancelAsync(booking.Id, ct) is not { } outcome)
        {
            return Problems.Conflict("booking.not_changeable", "This booking can no longer be cancelled online.");
        }

        return TypedResults.Ok(new CancelResponse(outcome.Booking.Status, new Money(outcome.Refunded, await settings.CurrencyAsync(ct))));
    }

    /// <summary>The Deposit or top-up still to pay, if any.</summary>
    private static Task<Guid?> OpenPaymentAsync(Guid bookingId, TokaDbContext db, CancellationToken ct) =>
        db.Payments.Where(p => p.SubjectId == bookingId && p.Status == Payments.PaymentStatus.Pending)
            .OrderByDescending(p => p.CreatedAt).Select(p => (Guid?)p.Id).FirstOrDefaultAsync(ct);

    private static async Task<IResult> GetManagedAsync(string token, ManagedBookings managed, RestaurantSettingsReader settings, RestaurantClock clock, TokaDbContext db, CancellationToken ct)
    {
        var booking = await managed.FindAsync(token, ct);
        if (booking is null)
        {
            return ManagedBookings.NotFound();
        }

        var currency = await settings.CurrencyAsync(ct);
        var local = await clock.LocalAsync(booking.StartsAt, ct);
        return TypedResults.Ok(new ManagedBooking(
            booking.Reference, booking.Area, booking.Status, booking.StartsAt,
            DateOnly.FromDateTime(local), local.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
            booking.PartySize, booking.GuestName, booking.Occasion,
            booking.Allergies.ToCodes(), booking.DietaryNotes, booking.SeatingPreference,
            new Money(booking.DepositDue, currency), new Money(booking.DepositPaid, currency), booking.DepositLockAt,
            await OpenPaymentAsync(booking.Id, db, ct)));
    }

    private static IResult Refused(BookingRefusal refusal) => refusal switch
    {
        BookingRefusal.CapacityTaken => Problems.Conflict("booking.capacity_taken", "That time has just been taken. Please choose another."),
        BookingRefusal.NotAStartTime => Problems.Problem(400, "booking.not_a_start_time", "We do not take bookings at that time."),
        BookingRefusal.InThePast => Problems.Problem(400, "booking.in_the_past", "That time has already passed."),
        BookingRefusal.TooLate => Problems.Problem(400, "booking.too_late", "Online booking closes two hours before. Please call us."),
        BookingRefusal.TooFarAhead => Problems.Problem(400, "booking.too_far_ahead", "Bookings open 60 days ahead."),
        BookingRefusal.PartySize => Problems.Problem(400, "booking.party_size", "That party size cannot be booked here. For larger groups, send a private dining enquiry."),
        BookingRefusal.CounterAllergy => Problems.Problem(400, "booking.counter_allergy",
            "The omakase counter serves one seafood menu, so we cannot cater for fish, crustacean or mollusc allergies there. The dining room can."),
        _ => throw new ArgumentOutOfRangeException(nameof(refusal)),
    };
}
