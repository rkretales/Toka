using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Settings;

public static class SettingsEndpoints
{
    public sealed record SettingsResponse(string Name, string Currency, string TimeZone, IReadOnlyList<VatCategoryResponse> VatCategories);

    public sealed record VatCategoryResponse(string Code, string Name, decimal RatePercent);

    public sealed record UpdateVatCategoryRequest(
        [property: Required, StringLength(64)] string Name,
        [property: Range(0, 100)] decimal RatePercent);

    public static IEndpointRouteBuilder MapSettingsEndpoints(this IEndpointRouteBuilder routes)
    {
        var settings = routes.MapGroup("/api/staff/settings").WithTags("Settings").RequireAuthorization(StaffPolicies.Manage);

        settings.MapGet("/", GetAsync);
        settings.MapPut("/vat-categories/{code}", UpdateVatCategoryAsync);

        return routes;
    }

    private static async Task<Ok<SettingsResponse>> GetAsync(TokaDbContext db, CancellationToken ct)
    {
        var restaurant = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
        var categories = await db.VatCategories.AsNoTracking()
            .OrderBy(c => c.Code)
            .Select(c => new VatCategoryResponse(c.Code, c.Name, c.RatePercent))
            .ToListAsync(ct);
        return TypedResults.Ok(new SettingsResponse(restaurant.Name, restaurant.Currency, restaurant.TimeZone, categories));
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
