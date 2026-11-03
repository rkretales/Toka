using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Costing;

public static class IngredientEndpoints
{
    public sealed record CreateIngredientRequest(
        [property: Required, StringLength(120)] string Name,
        PurchaseUnit Unit,
        [property: Range(typeof(decimal), "0.01", "100")] decimal YieldPercent,
        [property: Range(typeof(decimal), "0", "100000")] decimal PricePerUnit,
        DateOnly EffectiveFrom);

    public sealed record UpdateIngredientRequest(
        [property: Required, StringLength(120)] string Name,
        PurchaseUnit Unit,
        [property: Range(typeof(decimal), "0.01", "100")] decimal YieldPercent);

    public sealed record PriceRequest([property: Range(typeof(decimal), "0", "100000")] decimal PricePerUnit, DateOnly EffectiveFrom);

    public sealed record IngredientResponse(Guid Id, string Name, PurchaseUnit Unit, decimal YieldPercent, decimal? CurrentPrice, DateOnly? CurrentPriceFrom);

    public sealed record PriceResponse(DateOnly EffectiveFrom, decimal PricePerUnit);

    public sealed record ImportResponse(int Imported, IReadOnlyList<string> UnknownIngredients, IReadOnlyList<PriceList.InvalidLine> InvalidLines);

    public static RouteGroupBuilder MapIngredientEndpoints(this RouteGroupBuilder costing)
    {
        costing.MapGet("/ingredients", ListAsync);
        costing.MapPost("/ingredients", CreateAsync);
        costing.MapPut("/ingredients/{id:guid}", UpdateAsync);
        costing.MapGet("/ingredients/{id:guid}/prices", HistoryAsync);
        costing.MapPost("/ingredients/{id:guid}/prices", AddPriceAsync);
        costing.MapPost("/price-list", ImportAsync).Accepts<string>("text/csv").WithMetadata(new RequestSizeLimitAttribute(MaxPriceListBytes));
        return costing;
    }

    private static async Task<Ok<List<IngredientResponse>>> ListAsync(TokaDbContext db, RestaurantClock clock, CancellationToken ct)
    {
        var today = await clock.TodayAsync(ct);
        var ingredients = await db.Ingredients.AsNoTracking()
            .Where(i => !i.IsArchived)
            .OrderBy(i => i.Name)
            .Select(i => new
            {
                Ingredient = i,
                Current = db.IngredientPrices.Where(p => p.IngredientId == i.Id && p.EffectiveFrom <= today).OrderByDescending(p => p.EffectiveFrom).FirstOrDefault(),
            })
            .ToListAsync(ct);
        return TypedResults.Ok(ingredients
            .Select(x => new IngredientResponse(x.Ingredient.Id, x.Ingredient.Name, x.Ingredient.Unit, x.Ingredient.YieldPercent, x.Current?.PricePerUnit, x.Current?.EffectiveFrom))
            .ToList());
    }

    private static async Task<Created<IngredientResponse>> CreateAsync(CreateIngredientRequest request, TokaDbContext db, CancellationToken ct)
    {
        var ingredient = new Ingredient { Name = request.Name.Trim(), Unit = request.Unit, YieldPercent = request.YieldPercent };
        db.Ingredients.Add(ingredient);
        db.IngredientPrices.Add(new IngredientPrice { IngredientId = ingredient.Id, EffectiveFrom = request.EffectiveFrom, PricePerUnit = request.PricePerUnit });
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/staff/costing/ingredients/{ingredient.Id}",
            new IngredientResponse(ingredient.Id, ingredient.Name, ingredient.Unit, ingredient.YieldPercent, request.PricePerUnit, request.EffectiveFrom));
    }

    private static async Task<IResult> UpdateAsync(Guid id, UpdateIngredientRequest request, TokaDbContext db, CancellationToken ct)
    {
        var ingredient = await db.Ingredients.SingleOrDefaultAsync(i => i.Id == id, ct);
        if (ingredient is null)
        {
            return IngredientNotFound();
        }

        ingredient.Name = request.Name.Trim();
        ingredient.Unit = request.Unit;
        ingredient.YieldPercent = request.YieldPercent;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> HistoryAsync(Guid id, TokaDbContext db, CancellationToken ct)
    {
        if (!await db.Ingredients.AnyAsync(i => i.Id == id, ct))
        {
            return IngredientNotFound();
        }

        return TypedResults.Ok(await db.IngredientPrices.AsNoTracking()
            .Where(p => p.IngredientId == id)
            .OrderByDescending(p => p.EffectiveFrom)
            .Select(p => new PriceResponse(p.EffectiveFrom, p.PricePerUnit))
            .ToListAsync(ct));
    }

    private static async Task<IResult> AddPriceAsync(Guid id, PriceRequest request, TokaDbContext db, CancellationToken ct)
    {
        if (!await db.Ingredients.AnyAsync(i => i.Id == id, ct))
        {
            return IngredientNotFound();
        }

        db.IngredientPrices.Add(new IngredientPrice { IngredientId = id, EffectiveFrom = request.EffectiveFrom, PricePerUnit = request.PricePerUnit });
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Problems.Conflict("costing.price_exists", "This ingredient already has a price starting on that day.");
        }

        return TypedResults.Created($"/api/staff/costing/ingredients/{id}/prices", new PriceResponse(request.EffectiveFrom, request.PricePerUnit));
    }

    /// <summary>A supplier price list is a few hundred lines; anything near a megabyte is a mistake.</summary>
    private const long MaxPriceListBytes = 1_000_000;

    private static async Task<IResult> ImportAsync(HttpRequest http, TokaDbContext db, CancellationToken ct)
    {
        using var reader = new StreamReader(http.Body);
        var parsed = PriceList.Parse(await reader.ReadToEndAsync(ct));

        // Names are matched case-insensitively; if two Ingredients share a name, the older one wins.
        var ingredients = await db.Ingredients.Where(i => !i.IsArchived).OrderBy(i => i.Id).ToListAsync(ct);
        var byName = ingredients.GroupBy(i => i.Name.Trim(), StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
        var existing = (await db.IngredientPrices.Select(p => new { p.IngredientId, p.EffectiveFrom }).ToListAsync(ct))
            .Select(p => (p.IngredientId, p.EffectiveFrom))
            .ToHashSet();

        var unknown = new List<string>();
        var imported = 0;
        foreach (var entry in parsed.Entries)
        {
            if (!byName.TryGetValue(entry.Name, out var ingredient))
            {
                unknown.Add(entry.Name);
                continue;
            }

            // Re-importing the same list is harmless: a price already recorded for that day is skipped.
            if (existing.Add((ingredient.Id, entry.EffectiveFrom)))
            {
                db.IngredientPrices.Add(new IngredientPrice { IngredientId = ingredient.Id, EffectiveFrom = entry.EffectiveFrom, PricePerUnit = entry.PricePerUnit });
                imported++;
            }
        }

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Problems.Conflict("costing.import_conflict", "Prices were changed while the list was being imported. Import it again.");
        }

        return TypedResults.Ok(new ImportResponse(imported, unknown, parsed.Invalid));
    }

    private static IResult IngredientNotFound() => Problems.NotFound("costing.ingredient_not_found", "There is no ingredient with that id.");
}
