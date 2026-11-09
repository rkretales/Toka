using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Guests;

public static class GuestEndpoints
{
    public sealed record GuestRow(Guid Id, string Name, string? Email, int Visits, DateOnly? LastVisit, IReadOnlyList<string> Tags, Money? Spend);

    public sealed record Visit(string Reference, DateOnly Date, string LocalTime, Area Area, BookingStatus Status, int PartySize, Money? Spend);

    public sealed record GuestProfileResponse(
        Guid Id,
        string Name,
        string? Email,
        string Phone,
        string Language,
        IReadOnlyList<string> Tags,
        IReadOnlyList<string> Allergies,
        string Notes,
        string Preferences,
        DateTimeOffset? MarketingConsentAt,
        int NoShows,
        Money? Spend,
        IReadOnlyList<Visit> History);

    /// <summary>MarketingConsent can only be withdrawn here; consent is given by the guest when booking.</summary>
    public sealed record UpdateGuestRequest(
        string[]? Tags,
        string[]? Allergies,
        [property: StringLength(GuestProfile.NotesLength)] string? Notes,
        [property: StringLength(GuestProfile.PreferencesLength)] string? Preferences,
        bool? WithdrawMarketingConsent = null);

    public sealed record GuestLookup(Guid Id, string Name, IReadOnlyList<string> Tags, IReadOnlyList<string> Allergies, string Preferences, int Visits);

    public static IEndpointRouteBuilder MapGuestEndpoints(this IEndpointRouteBuilder routes)
    {
        var guests = routes.MapGroup("/api/staff/guests").WithTags("Guests").RequireAuthorization(StaffPolicies.FrontOfHouse);
        guests.MapGet("/", SearchAsync);
        guests.MapGet("/{id:guid}", GetAsync);
        guests.MapPut("/{id:guid}", UpdateAsync);
        guests.MapGet("/lookup", LookupAsync);
        return routes;
    }

    /// <summary>Guests come a page at a time, A to Z; the staff screen asks for the next page.</summary>
    private const int PageSize = 50;

    private static async Task<IResult> SearchAsync(HttpContext http, TokaDbContext db, GuestStats stats, CancellationToken ct, string? search = null, int skip = 0, string? sort = null)
    {
        var query = db.Guests.AsNoTracking().Where(g => g.AnonymisedAt == null);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Trim().Replace("%", "", StringComparison.Ordinal).Replace("_", "", StringComparison.Ordinal)}%";
            query = query.Where(g => EF.Functions.ILike(g.Name, pattern) || EF.Functions.ILike(g.Email!, pattern) || EF.Functions.ILike(g.Phone, pattern));
        }

        // A to Z by default; 'recent' puts whoever came last first, and guests who never came at the end.
        var ordered = sort == "recent"
            ? query
                .Select(g => new { Guest = g, Last = db.Bookings.Where(b => b.GuestId == g.Id && b.Status == BookingStatus.Completed).Max(b => (DateTimeOffset?)b.StartsAt) })
                .OrderBy(x => x.Last == null).ThenByDescending(x => x.Last).ThenBy(x => x.Guest.Name).ThenBy(x => x.Guest.Id)
                .Select(x => x.Guest)
            : query.OrderBy(g => g.Name).ThenBy(g => g.Id);
        var guests = await ordered.Skip(Math.Max(0, skip)).Take(PageSize).ToListAsync(ct);
        var figures = await stats.ForAsync([.. guests.Select(g => g.Id)], ct);
        var seesMoney = http.User.IsInRole(StaffRoles.Manager);
        return TypedResults.Ok(guests.Select(g =>
        {
            var f = figures[g.Id];
            return new GuestRow(g.Id, g.Name, g.Email, f.Visits, f.LastVisit, TagCodes(g.Tags, f.IsRegular), seesMoney ? f.Spend : null);
        }).ToList());
    }

    private static async Task<IResult> GetAsync(Guid id, HttpContext http, TokaDbContext db, GuestStats stats, RestaurantClock clock, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var guest = await db.Guests.AsNoTracking().SingleOrDefaultAsync(g => g.Id == id, ct);
        if (guest is null)
        {
            return NotFound();
        }

        var seesMoney = http.User.IsInRole(StaffRoles.Manager);
        var figures = (await stats.ForAsync([id], ct))[id];
        var zone = await clock.TimeZoneAsync(ct);
        var currency = await settings.CurrencyAsync(ct);
        var bookings = await db.Bookings.AsNoTracking().Where(b => b.GuestId == id && b.Status != BookingStatus.Lapsed).OrderByDescending(b => b.StartsAt).ToListAsync(ct);
        var ids = bookings.Select(b => b.Id).ToList();
        var billNet = await db.Bills.AsNoTracking().Where(b => ids.Contains(b.BookingId)).ToDictionaryAsync(b => b.BookingId, b => b.Net, ct);

        var history = bookings.Select(b =>
        {
            var local = TimeZoneInfo.ConvertTime(b.StartsAt, zone);
            Money? spend = seesMoney && billNet.TryGetValue(b.Id, out var net) ? new Money(net, currency) : null;
            return new Visit(b.Reference, DateOnly.FromDateTime(local.DateTime), local.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture), b.Area, b.Status, b.PartySize, spend);
        }).ToList();

        return TypedResults.Ok(new GuestProfileResponse(
            guest.Id, guest.Name, guest.Email, guest.Phone, guest.Language, TagCodes(guest.Tags, figures.IsRegular), guest.Allergies.ToCodes(),
            guest.Notes, guest.Preferences, guest.MarketingConsentAt, figures.NoShows, seesMoney ? figures.Spend : null, history));
    }

    /// <summary>R29: a host taking a booking sees who is calling and what they told us before.</summary>
    private static async Task<IResult> LookupAsync(string email, TokaDbContext db, GuestStats stats, CancellationToken ct)
    {
        var normalised = GuestProfile.Normalise(email);
        var guest = await db.Guests.AsNoTracking().SingleOrDefaultAsync(g => g.Email == normalised, ct);
        if (guest is null)
        {
            return NotFound();
        }

        var figures = (await stats.ForAsync([guest.Id], ct))[guest.Id];
        return TypedResults.Ok(new GuestLookup(guest.Id, guest.Name, TagCodes(guest.Tags, figures.IsRegular), guest.Allergies.ToCodes(), guest.Preferences, figures.Visits));
    }

    private static async Task<IResult> UpdateAsync(Guid id, UpdateGuestRequest request, TokaDbContext db, CancellationToken ct)
    {
        var guest = await db.Guests.SingleOrDefaultAsync(g => g.Id == id && g.AnonymisedAt == null, ct);
        if (guest is null)
        {
            return NotFound();
        }

        if (request.Tags is not null)
        {
            if (!TryParseTags(request.Tags, out var tags))
            {
                return Problems.Validation("tags", "Tags staff set are vip and press; regular is earned by visits.");
            }

            guest.Tags = tags;
        }

        if (request.Allergies is not null)
        {
            if (!MenuCodes.TryParseAllergens(request.Allergies, out var allergies, out _))
            {
                return Problems.Validation("allergies", "Use the names of the 14 allergens.");
            }

            guest.Allergies = allergies;
        }

        if (request.WithdrawMarketingConsent == true)
        {
            guest.MarketingConsentAt = null;
        }

        guest.Notes = request.Notes?.Trim() ?? guest.Notes;
        guest.Preferences = request.Preferences?.Trim() ?? guest.Preferences;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    public static IReadOnlyList<string> TagCodes(GuestTags tags, bool isRegular)
    {
        var codes = new List<string>();
        if (tags.HasFlag(GuestTags.Vip))
        {
            codes.Add("vip");
        }

        if (tags.HasFlag(GuestTags.Press))
        {
            codes.Add("press");
        }

        if (isRegular)
        {
            codes.Add("regular");
        }

        return codes;
    }

    private static bool TryParseTags(IEnumerable<string> codes, out GuestTags tags)
    {
        tags = GuestTags.None;
        foreach (var code in codes)
        {
            switch (code)
            {
                case "vip":
                    tags |= GuestTags.Vip;
                    break;
                case "press":
                    tags |= GuestTags.Press;
                    break;
                default:
                    return false;
            }
        }

        return true;
    }

    public static IResult NotFound() => Problems.NotFound("guest.not_found", "There is no guest with that id.");
}
