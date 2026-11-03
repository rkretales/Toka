using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Catering;

/// <summary>The Manager's catering screen: Packages, the pipeline of Events, and Quotes.</summary>
public static class CateringStaffEndpoints
{
    public sealed record LocalizedDto([property: Required, StringLength(120)] string En, [property: StringLength(120)] string? Ja);

    public sealed record PackageRequest(
        [property: Required] LocalizedDto Name,
        [property: Required] LocalizedDto Description,
        [property: Range(0.01, 10_000)] decimal PricePerGuest,
        [property: Required] string VatCategory,
        [property: Range(1, 300)] int MinGuests,
        Guid[]? DishIds);

    public sealed record Created(Guid Id);

    public sealed record EventRow(Guid Id, string Reference, CateringStatus Status, DateOnly EventDate, string StartTime, int Guests, string GuestName, Money? QuoteTotal, Money Paid, DateOnly BalanceDueOn, bool BalanceOverdue);

    public static IEndpointRouteBuilder MapCateringStaffEndpoints(this IEndpointRouteBuilder routes)
    {
        var staff = routes.MapGroup("/api/staff/catering").WithTags("Catering").RequireAuthorization(StaffPolicies.Manage);
        staff.MapGet("/", ListAsync);
        staff.MapGet("/packages", PackagesAsync);
        staff.MapPost("/packages", CreatePackageAsync);
        staff.MapPut("/packages/{id:guid}", UpdatePackageAsync);
        staff.MapPost("/packages/{id:guid}/archive", ArchivePackageAsync);
        return routes;
    }

    private static async Task<IResult> ListAsync(string? status, TokaDbContext db, RestaurantSettingsReader settings, RestaurantClock clock, TimeProvider time, CancellationToken ct)
    {
        var currency = await settings.CurrencyAsync(ct);
        var query = db.CateringEvents.AsNoTracking();
        if (status is not null)
        {
            // Statuses arrive kebab-case (balance-paid), like every enum in the API.
            if (!Enum.TryParse<CateringStatus>(status.Replace("-", "", StringComparison.Ordinal), ignoreCase: true, out var only))
            {
                return Problems.Validation("status", "Unknown status.");
            }

            query = query.Where(e => e.Status == only);
        }

        var events = await query.OrderBy(e => e.EventDate).ThenBy(e => e.StartTime).ToListAsync(ct);
        var ids = events.Select(e => e.Id).ToList();
        var latest = await db.QuoteVersions.AsNoTracking().IgnoreAutoIncludes()
            .Where(v => ids.Contains(v.EventId))
            .GroupBy(v => v.EventId)
            .Select(g => g.OrderByDescending(v => v.Number).Select(v => new { v.EventId, v.Gross, v.ExpiresAt }).First())
            .ToDictionaryAsync(v => v.EventId, ct);
        var now = time.GetUtcNow();
        var today = await clock.TodayAsync(ct);

        // A lapsed Quote reads as Expired here too, before the sweeper records it.
        CateringStatus Shown(CateringEvent e) => e.Status == CateringStatus.Quoted && latest.TryGetValue(e.Id, out var v) && v.ExpiresAt <= now ? CateringStatus.Expired : e.Status;
        return TypedResults.Ok(events.Select(e => new EventRow(
            e.Id, e.Reference, Shown(e), e.EventDate, e.StartTime.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture), e.Guests, e.GuestName,
            latest.TryGetValue(e.Id, out var quoted) ? new Money(quoted.Gross, currency) : null,
            new Money(e.Paid, currency), CateringRules.BalanceDueOn(e.EventDate), CateringRules.IsBalanceOverdue(Shown(e), e.EventDate, today))).ToList());
    }

    private static async Task<IResult> PackagesAsync(TokaDbContext db, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var currency = await settings.CurrencyAsync(ct);
        var packages = await db.CateringPackages.AsNoTracking().Where(p => !p.IsArchived).OrderBy(p => p.SortOrder).ToListAsync(ct);
        return TypedResults.Ok(packages.Select(p => new { package = CateringEndpoints.ToResponse(p, currency), vatCategory = p.VatCategoryCode, dishIds = p.DishIds }).ToList());
    }

    private static async Task<IResult> CreatePackageAsync(PackageRequest request, TokaDbContext db, CancellationToken ct)
    {
        if (await CheckPackageAsync(request, db, ct) is { } problem)
        {
            return problem;
        }

        var package = new CateringPackage
        {
            Name = new LocalizedText(request.Name.En.Trim(), request.Name.Ja?.Trim() ?? ""),
            Description = new LocalizedText(request.Description.En.Trim(), request.Description.Ja?.Trim() ?? ""),
            PricePerGuest = request.PricePerGuest,
            VatCategoryCode = request.VatCategory,
            MinGuests = request.MinGuests,
            DishIds = [.. request.DishIds ?? []],
            SortOrder = await db.CateringPackages.CountAsync(ct),
        };
        db.CateringPackages.Add(package);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/staff/catering/packages/{package.Id}", new Created(package.Id));
    }

    private static async Task<IResult> UpdatePackageAsync(Guid id, PackageRequest request, TokaDbContext db, CancellationToken ct)
    {
        var package = await db.CateringPackages.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (package is null)
        {
            return PackageNotFound();
        }

        if (await CheckPackageAsync(request, db, ct) is { } problem)
        {
            return problem;
        }

        // Quote lines already sent keep their own price and name (ADR 0004); only new Versions see this.
        package.Name = new LocalizedText(request.Name.En.Trim(), request.Name.Ja?.Trim() ?? "");
        package.Description = new LocalizedText(request.Description.En.Trim(), request.Description.Ja?.Trim() ?? "");
        package.PricePerGuest = request.PricePerGuest;
        package.VatCategoryCode = request.VatCategory;
        package.MinGuests = request.MinGuests;
        package.DishIds = [.. request.DishIds ?? []];
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> ArchivePackageAsync(Guid id, TokaDbContext db, CancellationToken ct) =>
        await db.CateringPackages.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.IsArchived, true), ct) == 0
            ? PackageNotFound()
            : TypedResults.NoContent();

    private static async Task<IResult?> CheckPackageAsync(PackageRequest request, TokaDbContext db, CancellationToken ct)
    {
        if (!await db.VatCategories.AnyAsync(c => c.Code == request.VatCategory, ct))
        {
            return Problems.Validation("vatCategory", "Choose an existing VAT category.");
        }

        var dishIds = request.DishIds ?? [];
        return await db.Dishes.CountAsync(d => dishIds.Contains(d.Id), ct) != dishIds.Distinct().Count()
            ? Problems.Validation("dishIds", "One of the dishes does not exist.")
            : null;
    }

    private static IResult PackageNotFound() => Problems.NotFound("catering.package_not_found", "That package does not exist.");
}
