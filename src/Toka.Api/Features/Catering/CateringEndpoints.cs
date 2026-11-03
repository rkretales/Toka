using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Guests;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Catering;

/// <summary>The guest side of catering: Packages, Enquiries (R38) and the Quote reached by its Manage Link.</summary>
public static class CateringEndpoints
{
    public sealed record PackageResponse(Guid Id, LocalizedText Name, LocalizedText Description, Money PricePerGuest, int MinGuests);

    public sealed record ContactDto([property: Required, StringLength(120)] string Name, [property: Required, EmailAddress, StringLength(254)] string Email, [property: Required, StringLength(40)] string Phone);

    public sealed record EnquiryRequest(
        DateOnly EventDate,
        TimeOnly StartTime,
        [property: Range(1, 10_000)] int Guests,
        Guid? PackageId,
        [property: Required, StringLength(300)] string Address,
        [property: Required] ContactDto Guest,
        [property: StringLength(2000)] string? Message,
        [property: RegularExpression("^(en|ja)$")] string? Language);

    public sealed record EnquiryResponse(string Reference);

    public static IEndpointRouteBuilder MapCateringEndpoints(this IEndpointRouteBuilder routes)
    {
        var catering = routes.MapGroup("/api/catering").WithTags("Catering").AllowAnonymous();
        catering.MapGet("/packages", PackagesAsync);
        catering.MapPost("/enquiries", EnquireAsync);
        return routes;
    }

    private static async Task<IResult> PackagesAsync(TokaDbContext db, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var currency = await settings.CurrencyAsync(ct);
        var packages = await db.CateringPackages.AsNoTracking().Where(p => !p.IsArchived).OrderBy(p => p.SortOrder).ThenBy(p => p.PricePerGuest).ToListAsync(ct);
        return TypedResults.Ok(packages.Select(p => ToResponse(p, currency)).ToList());
    }

    internal static PackageResponse ToResponse(CateringPackage p, string currency) =>
        new(p.Id, p.Name, p.Description, new Money(p.PricePerGuest, currency), p.MinGuests);

    private static async Task<IResult> EnquireAsync(EnquiryRequest request, TokaDbContext db, GuestBook guests, CateringEmails emails, RestaurantClock clock, TimeProvider time, CancellationToken ct)
    {
        var refusal = CateringRules.CheckEnquiry(request.EventDate, request.Guests, await clock.TodayAsync(ct));
        if (refusal is { } why)
        {
            return why switch
            {
                EnquiryRefusal.TooSoon => Problems.Problem(400, "catering.too_soon", $"Catering needs at least {CateringRules.MinDaysAhead} days' notice. Please choose a later date."),
                EnquiryRefusal.TooFewGuests => Problems.Problem(400, "catering.too_few_guests", $"Catering starts at {CateringRules.MinGuests} guests."),
                _ => Problems.Problem(400, "catering.too_many_guests", $"For more than {CateringRules.MaxGuests} guests, please call us."),
            };
        }

        if (request.PackageId is { } packageId)
        {
            var package = await db.CateringPackages.AsNoTracking().SingleOrDefaultAsync(p => p.Id == packageId && !p.IsArchived, ct);
            if (package is null)
            {
                return Problems.Validation("packageId", "That package is no longer offered.");
            }

            if (request.Guests < package.MinGuests)
            {
                return Problems.Problem(400, "catering.too_few_guests", $"{package.Name.En} starts at {package.MinGuests} guests.");
            }
        }

        var language = request.Language ?? "en";
        var zone = await clock.TimeZoneAsync(ct);
        var cateringEvent = new CateringEvent
        {
            Reference = References.New("TC"),
            Status = CateringStatus.Enquiry,
            EventDate = request.EventDate,
            StartTime = request.StartTime,
            StartsAt = Availability.ToInstant(request.EventDate, request.StartTime, zone),
            Guests = request.Guests,
            Address = request.Address.Trim(),
            PackageId = request.PackageId,
            GuestName = request.Guest.Name.Trim(),
            GuestEmail = request.Guest.Email.Trim(),
            GuestPhone = request.Guest.Phone.Trim(),
            Language = language,
            Message = request.Message?.Trim() ?? "",
            CreatedAt = time.GetUtcNow(),
        };

        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            cateringEvent.GuestId = await guests.AttachAsync(new GuestContact(cateringEvent.GuestEmail, cateringEvent.GuestName, cateringEvent.GuestPhone, language, Allergens.None, false), cancellation);
            db.CateringEvents.Add(cateringEvent);
            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);

        await emails.SendEnquiryReceivedAsync(cateringEvent, ct);
        return TypedResults.Created((string?)null, new EnquiryResponse(cateringEvent.Reference));
    }
}
