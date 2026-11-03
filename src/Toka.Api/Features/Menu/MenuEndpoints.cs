using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Menu;

public static class MenuEndpoints
{
    public sealed record TextDto([property: Required, StringLength(120)] string En, [property: Required, StringLength(120)] string Ja)
    {
        public LocalizedText ToText() => new(En.Trim(), Ja.Trim());
    }

    public sealed record DescriptionDto([property: StringLength(600)] string? En, [property: StringLength(600)] string? Ja)
    {
        public LocalizedText ToText() => new(En?.Trim() ?? "", Ja?.Trim() ?? "");
    }

    public sealed record SectionRequest([property: Required] TextDto Name, MenuKind Kind, int SortOrder = 0);

    public sealed record SectionResponse(Guid Id, LocalizedText Name, MenuKind Kind, int SortOrder);

    public sealed record DishRequest(
        Guid SectionId,
        [property: Required] TextDto Name,
        DescriptionDto? Description,
        [property: Range(typeof(decimal), "0.01", "100000")] decimal GrossPrice,
        [property: Required] string VatCategory,
        string[]? Allergens,
        string[]? Channels,
        int SortOrder = 0,
        [property: Range(1, 100)] decimal? TargetFoodCostPercent = null);

    public sealed record DishResponse(
        Guid Id,
        Guid SectionId,
        LocalizedText Name,
        LocalizedText Description,
        Money GrossPrice,
        Money NetPrice,
        string VatCategory,
        IReadOnlyList<string> Allergens,
        IReadOnlyList<string> Channels,
        int SortOrder,
        bool IsArchived,
        decimal? TargetFoodCostPercent);

    public static IEndpointRouteBuilder MapMenuEndpoints(this IEndpointRouteBuilder routes)
    {
        var menu = routes.MapGroup("/api/staff/menu").WithTags("Menu").RequireAuthorization(StaffPolicies.Manage);

        menu.MapGet("/sections", ListSectionsAsync);
        menu.MapPost("/sections", CreateSectionAsync);
        menu.MapGet("/dishes", ListDishesAsync);
        menu.MapPost("/dishes", CreateDishAsync);
        menu.MapPut("/dishes/{id:guid}", UpdateDishAsync);
        menu.MapDelete("/dishes/{id:guid}", ArchiveDishAsync);

        return routes;
    }

    private static async Task<Ok<List<SectionResponse>>> ListSectionsAsync(TokaDbContext db, CancellationToken ct) =>
        TypedResults.Ok(await db.MenuSections.AsNoTracking()
            .OrderBy(s => s.Kind).ThenBy(s => s.SortOrder)
            .Select(s => new SectionResponse(s.Id, s.Name, s.Kind, s.SortOrder))
            .ToListAsync(ct));

    private static async Task<Created<SectionResponse>> CreateSectionAsync(SectionRequest request, TokaDbContext db, CancellationToken ct)
    {
        var section = new MenuSection { Name = request.Name.ToText(), Kind = request.Kind, SortOrder = request.SortOrder };
        db.MenuSections.Add(section);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/staff/menu/sections/{section.Id}",
            new SectionResponse(section.Id, section.Name, section.Kind, section.SortOrder));
    }

    private static async Task<Ok<List<DishResponse>>> ListDishesAsync(TokaDbContext db, CancellationToken ct, bool includeArchived = false)
    {
        var pricing = await DishPricing.LoadAsync(db, ct);
        var dishes = await db.Dishes.AsNoTracking()
            .Where(d => includeArchived || !d.IsArchived)
            .OrderBy(d => d.SectionId).ThenBy(d => d.SortOrder).ThenBy(d => d.Name.En)
            .ToListAsync(ct);
        return TypedResults.Ok(dishes.Select(pricing.ToResponse).ToList());
    }

    private static async Task<IResult> CreateDishAsync(DishRequest request, TokaDbContext db, MenuChanges changes, CancellationToken ct)
    {
        var dish = new Dish { Name = request.Name.ToText(), Description = LocalizedText.Empty, VatCategoryCode = request.VatCategory };
        if (await ApplyAsync(dish, request, db, ct) is { } invalid)
        {
            return invalid;
        }

        db.Dishes.Add(dish);
        await db.SaveChangesAsync(ct);
        await changes.PublishAsync(ct);
        var pricing = await DishPricing.LoadAsync(db, ct);
        return TypedResults.Created($"/api/staff/menu/dishes/{dish.Id}", pricing.ToResponse(dish));
    }

    private static async Task<IResult> UpdateDishAsync(Guid id, DishRequest request, TokaDbContext db, MenuChanges changes, CancellationToken ct)
    {
        var dish = await db.Dishes.SingleOrDefaultAsync(d => d.Id == id, ct);
        if (dish is null)
        {
            return Problems.NotFound("menu.dish_not_found", "There is no dish with that id.");
        }

        if (await ApplyAsync(dish, request, db, ct) is { } invalid)
        {
            return invalid;
        }

        await db.SaveChangesAsync(ct);
        await changes.PublishAsync(ct);
        var pricing = await DishPricing.LoadAsync(db, ct);
        return TypedResults.Ok(pricing.ToResponse(dish));
    }

    private static async Task<IResult> ArchiveDishAsync(Guid id, TokaDbContext db, MenuChanges changes, CancellationToken ct)
    {
        // A Set Menu must not keep serving a Dish that is off the menu; archive the Set Menu first.
        var servedIn = await db.SetMenus.Where(s => !s.IsArchived && s.Courses.Any(c => c.DishId == id)).Select(s => s.Name.En).ToListAsync(ct);
        if (servedIn.Count > 0)
        {
            return Problems.Conflict("menu.dish_in_set_menu", "This dish is still served in a set menu.", $"Remove it from: {string.Join(", ", servedIn)}.");
        }

        var archived = await db.Dishes.Where(d => d.Id == id).ExecuteUpdateAsync(s => s.SetProperty(d => d.IsArchived, true), ct);
        if (archived == 0)
        {
            return Problems.NotFound("menu.dish_not_found", "There is no dish with that id.");
        }

        await changes.PublishAsync(ct);
        return TypedResults.NoContent();
    }

    /// <summary>Validates the references a request makes and copies it onto the Dish; returns a problem if invalid.</summary>
    private static async Task<IResult?> ApplyAsync(Dish dish, DishRequest request, TokaDbContext db, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        if (!await db.MenuSections.AnyAsync(s => s.Id == request.SectionId, ct))
        {
            errors["sectionId"] = ["There is no menu section with that id."];
        }

        if (!await db.VatCategories.AnyAsync(c => c.Code == request.VatCategory, ct))
        {
            errors["vatCategory"] = [$"'{request.VatCategory}' is not a VAT category."];
        }

        if (!MenuCodes.TryParseAllergens(request.Allergens ?? [], out var allergens, out var unknown))
        {
            errors["allergens"] = [$"Not one of the 14 allergens: {string.Join(", ", unknown)}."];
        }

        if (!MenuCodes.TryParseChannels(request.Channels ?? [], out var channels))
        {
            errors["channels"] = ["Channels are 'dine-in' and 'online'."];
        }

        if (errors.Count > 0)
        {
            return Problems.Validation(errors);
        }

        dish.SectionId = request.SectionId;
        dish.Name = request.Name.ToText();
        dish.Description = request.Description?.ToText() ?? LocalizedText.Empty;
        dish.GrossPrice = request.GrossPrice;
        dish.VatCategoryCode = request.VatCategory;
        dish.Allergens = allergens;
        dish.Channels = channels;
        dish.SortOrder = request.SortOrder;
        dish.TargetFoodCostPercent = request.TargetFoodCostPercent;
        return null;
    }
}
