using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Costing;

public static class RecipeEndpoints
{
    public sealed record LineRequest(Guid? IngredientId, Guid? PrepRecipeId, [property: Range(typeof(decimal), "0.0001", "10000")] decimal Quantity)
    {
        public RecipeLine ToLine() => new(IngredientId, PrepRecipeId, Quantity);
    }

    public sealed record RecipeRequest([property: Required] LineRequest[] Lines);

    public sealed record PrepRecipeRequest(
        [property: Required, StringLength(120)] string Name,
        [property: Range(typeof(decimal), "0.0001", "10000")] decimal OutputQuantity,
        PurchaseUnit OutputUnit,
        [property: Required, MinLength(1)] LineRequest[] Lines);

    public sealed record LineResponse(Guid? IngredientId, Guid? PrepRecipeId, decimal Quantity);

    public sealed record PrepRecipeResponse(Guid Id, string Name, decimal OutputQuantity, PurchaseUnit OutputUnit, IReadOnlyList<LineResponse> Lines);

    public sealed record DishCostRow(
        Guid DishId,
        LocalizedText Name,
        MenuKind Kind,
        decimal NetPrice,
        bool HasRecipe,
        decimal? Cost,
        bool CostIsComplete,
        decimal? FoodCostPercent,
        decimal TargetFoodCostPercent,
        bool OverTarget);

    public sealed record SetMenuCostRow(Guid SetMenuId, LocalizedText Name, decimal NetPrice, decimal? Cost, decimal? FoodCostPercent, decimal TargetFoodCostPercent, bool OverTarget);

    public sealed record CostReport(DateOnly On, IReadOnlyList<DishCostRow> Dishes, IReadOnlyList<SetMenuCostRow> SetMenus);

    public static RouteGroupBuilder MapRecipeEndpoints(this RouteGroupBuilder costing)
    {
        costing.MapGet("/prep-recipes", ListPrepRecipesAsync);
        costing.MapPost("/prep-recipes", CreatePrepRecipeAsync);
        costing.MapPut("/prep-recipes/{id:guid}", UpdatePrepRecipeAsync);
        costing.MapGet("/recipes/{dishId:guid}", GetRecipeAsync);
        costing.MapPut("/recipes/{dishId:guid}", PutRecipeAsync);
        costing.MapGet("/dish-costs", DishCostsAsync);
        return costing;
    }

    private static async Task<Ok<List<PrepRecipeResponse>>> ListPrepRecipesAsync(TokaDbContext db, CancellationToken ct) =>
        TypedResults.Ok((await db.PrepRecipes.AsNoTracking().OrderBy(p => p.Name).ToListAsync(ct)).Select(ToResponse).ToList());

    private static async Task<IResult> CreatePrepRecipeAsync(PrepRecipeRequest request, TokaDbContext db, CancellationToken ct)
    {
        var prep = new PrepRecipe { Name = request.Name.Trim() };
        if (await ApplyAsync(prep, request, db, ct) is { } invalid)
        {
            return invalid;
        }

        db.PrepRecipes.Add(prep);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/staff/costing/prep-recipes/{prep.Id}", ToResponse(prep));
    }

    private static async Task<IResult> UpdatePrepRecipeAsync(Guid id, PrepRecipeRequest request, TokaDbContext db, CancellationToken ct)
    {
        var prep = await db.PrepRecipes.SingleOrDefaultAsync(p => p.Id == id, ct);
        if (prep is null)
        {
            return Problems.NotFound("costing.prep_recipe_not_found", "There is no prep recipe with that id.");
        }

        if (await ApplyAsync(prep, request, db, ct) is { } invalid)
        {
            return invalid;
        }

        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(ToResponse(prep));
    }

    private static async Task<IResult?> ApplyAsync(PrepRecipe prep, PrepRecipeRequest request, TokaDbContext db, CancellationToken ct)
    {
        var lines = request.Lines.Select(l => l.ToLine()).ToList();
        if (PrepRecipeCost.Validate(new PrepRecipeCost(request.OutputQuantity, lines)) is RecipeProblem.NestedPrepRecipe)
        {
            return Problems.Validation("lines", "A prep recipe is made from ingredients only, not from other prep recipes.");
        }

        if (await InvalidLinesAsync(lines, db, ct) is { } invalid)
        {
            return invalid;
        }

        prep.Name = request.Name.Trim();
        prep.OutputQuantity = request.OutputQuantity;
        prep.OutputUnit = request.OutputUnit;
        prep.ReplaceLines(lines);
        return null;
    }

    private static async Task<IResult> GetRecipeAsync(Guid dishId, TokaDbContext db, CancellationToken ct)
    {
        var recipe = await db.DishRecipes.AsNoTracking().SingleOrDefaultAsync(r => r.DishId == dishId, ct);
        return TypedResults.Ok(new { dishId, lines = recipe?.Lines.Select(l => new LineResponse(l.IngredientId, l.PrepRecipeId, l.Quantity)).ToList() ?? [] });
    }

    private static async Task<IResult> PutRecipeAsync(Guid dishId, RecipeRequest request, TokaDbContext db, CancellationToken ct)
    {
        if (!await db.Dishes.AnyAsync(d => d.Id == dishId, ct))
        {
            return Problems.NotFound("menu.dish_not_found", "There is no dish with that id.");
        }

        var lines = request.Lines.Select(l => l.ToLine()).ToList();
        if (await InvalidLinesAsync(lines, db, ct) is { } invalid)
        {
            return invalid;
        }

        var recipe = await db.DishRecipes.SingleOrDefaultAsync(r => r.DishId == dishId, ct);
        if (recipe is null)
        {
            recipe = new DishRecipe { DishId = dishId };
            db.DishRecipes.Add(recipe);
        }

        recipe.ReplaceLines(lines);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    /// <summary>Every line names exactly one existing Ingredient or Prep Recipe.</summary>
    private static async Task<IResult?> InvalidLinesAsync(IReadOnlyList<RecipeLine> lines, TokaDbContext db, CancellationToken ct)
    {
        if (lines.Any(l => (l.IngredientId is null) == (l.PrepRecipeId is null)))
        {
            return Problems.Validation("lines", "Each line names either an ingredient or a prep recipe.");
        }

        var ingredientIds = lines.Where(l => l.IngredientId is not null).Select(l => l.IngredientId!.Value).Distinct().ToList();
        var prepIds = lines.Where(l => l.PrepRecipeId is not null).Select(l => l.PrepRecipeId!.Value).Distinct().ToList();
        var knownIngredients = await db.Ingredients.CountAsync(i => ingredientIds.Contains(i.Id), ct);
        var knownPreps = await db.PrepRecipes.CountAsync(p => prepIds.Contains(p.Id), ct);
        return knownIngredients == ingredientIds.Count && knownPreps == prepIds.Count
            ? null
            : Problems.Validation("lines", "A line refers to an ingredient or prep recipe that does not exist.");
    }

    /// <summary>Dish and Set Menu costs on a date (today by default), with Food Cost % against target (R9, R11).</summary>
    private static async Task<Ok<CostReport>> DishCostsAsync(TokaDbContext db, RestaurantClock clock, DishCosts costs, CancellationToken ct, DateOnly? on = null)
    {
        var date = on ?? await clock.TodayAsync(ct);
        var report = await CostReports.BuildAsync(db, costs, date, ct);
        return TypedResults.Ok(report);
    }

    private static PrepRecipeResponse ToResponse(PrepRecipe prep) =>
        new(prep.Id, prep.Name, prep.OutputQuantity, prep.OutputUnit, [.. prep.Lines.Select(l => new LineResponse(l.IngredientId, l.PrepRecipeId, l.Quantity))]);
}
