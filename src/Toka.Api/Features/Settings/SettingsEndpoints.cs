using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Settings;

public static class SettingsEndpoints
{
    public sealed record SettingsResponse(
        string Name,
        string Currency,
        string TimeZone,
        decimal FoodTargetPercent,
        decimal DrinkTargetPercent,
        IReadOnlyList<VatCategoryResponse> VatCategories);

    public sealed record VatCategoryResponse(string Code, string Name, decimal RatePercent);

    public sealed record PublicRestaurant(string Name, string Currency, string TimeZone, bool Demo, bool Scenarios);

    /// <summary>Currency is fixed once the restaurant has prices; changing it would silently relabel every amount.</summary>
    public sealed record UpdateSettingsRequest(
        [property: Required, StringLength(100)] string Name,
        [property: Required] string TimeZone,
        [property: Range(1, 100)] decimal? FoodTargetPercent = null,
        [property: Range(1, 100)] decimal? DrinkTargetPercent = null);

    public sealed record UpdateVatCategoryRequest(
        [property: Required, StringLength(64)] string Name,
        [property: Range(0, 100)] decimal RatePercent);

    public static IEndpointRouteBuilder MapSettingsEndpoints(this IEndpointRouteBuilder routes)
    {
        var settings = routes.MapGroup("/api/staff/settings").WithTags("Settings").RequireAuthorization(StaffPolicies.Manage);

        settings.MapGet("/", GetAsync);
        settings.MapPut("/", UpdateAsync);
        settings.MapPut("/vat-categories/{code}", UpdateVatCategoryAsync);

        // What the guest site needs to format prices and times; nothing commercial.
        routes.MapGet("/api/restaurant", async (RestaurantSettingsReader reader, IConfiguration configuration, CancellationToken ct) =>
        {
            var restaurant = await reader.GetAsync(ct);
            return TypedResults.Ok(new PublicRestaurant(restaurant.Name, restaurant.Currency, restaurant.TimeZone, configuration.GetValue<bool>("Demo:Enabled"), Features.Demo.DemoEndpoints.ScenariosOn(configuration)));
        }).WithTags("Settings").AllowAnonymous();

        return routes;
    }

    private static async Task<Ok<SettingsResponse>> GetAsync(TokaDbContext db, CancellationToken ct)
    {
        var restaurant = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
        var categories = await db.VatCategories.AsNoTracking()
            .OrderBy(c => c.Code)
            .Select(c => new VatCategoryResponse(c.Code, c.Name, c.RatePercent))
            .ToListAsync(ct);
        return TypedResults.Ok(new SettingsResponse(restaurant.Name, restaurant.Currency, restaurant.TimeZone, restaurant.FoodTargetPercent, restaurant.DrinkTargetPercent, categories));
    }

    private static async Task<IResult> UpdateAsync(UpdateSettingsRequest request, TokaDbContext db, RestaurantSettingsCache cache, CancellationToken ct)
    {
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(request.TimeZone, out var zone) || !zone.HasIanaId)
        {
            return Problems.Validation("timeZone", "Use an IANA time zone, for example Europe/Amsterdam.");
        }

        var restaurant = await db.RestaurantSettings.SingleAsync(ct);
        restaurant.Name = request.Name.Trim();
        restaurant.TimeZone = request.TimeZone;
        restaurant.FoodTargetPercent = request.FoodTargetPercent ?? restaurant.FoodTargetPercent;
        restaurant.DrinkTargetPercent = request.DrinkTargetPercent ?? restaurant.DrinkTargetPercent;
        await db.SaveChangesAsync(ct);
        cache.Clear();
        return TypedResults.NoContent();
    }

    private static async Task<IResult> UpdateVatCategoryAsync(string code, UpdateVatCategoryRequest request, TokaDbContext db, CancellationToken ct)
    {
        var category = await db.VatCategories.SingleOrDefaultAsync(c => c.Code == code, ct);
        if (category is null)
        {
            return Problems.NotFound("settings.vat_category_not_found", "There is no VAT category with that code.");
        }

        category.Name = request.Name;
        category.RatePercent = request.RatePercent;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }
}
