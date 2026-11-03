using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Costing;

/// <summary>
/// Costs Dishes from the database: loads the Cost Book once, then prices any number of Recipes.
/// Sales use it to take Cost Snapshots (ADR 0004); the costing screens use it for current margins.
/// </summary>
public sealed class DishCosts(TokaDbContext db)
{
    private CostBook? _book;
    private Func<CostBook, CostBook> _adjust = book => book;

    /// <summary>Costs as they would be if this price were recorded; nothing is saved.</summary>
    public DishCosts WithPrice(Guid ingredientId, PriceEntry price) =>
        new(db) { _adjust = book => _adjust(book).WithPrice(ingredientId, price) };

    /// <summary>The Dish Cost of each Dish that has a Recipe. Dishes without one are absent.</summary>
    public async Task<IReadOnlyDictionary<Guid, DishCost>> OnAsync(IReadOnlyCollection<Guid> dishIds, DateOnly on, CancellationToken ct)
    {
        var book = await BookAsync(ct);
        var recipes = await db.DishRecipes.AsNoTracking().Where(r => dishIds.Contains(r.DishId)).ToListAsync(ct);
        return recipes.ToDictionary(r => r.DishId, r => book.CostOf(r.Lines.Select(l => l.ToLine()), on));
    }

    private async Task<CostBook> BookAsync(CancellationToken ct)
    {
        if (_book is not null)
        {
            return _book;
        }

        var ingredients = await db.Ingredients.AsNoTracking().Select(i => new { i.Id, i.YieldPercent }).ToListAsync(ct);
        var prices = (await db.IngredientPrices.AsNoTracking().ToListAsync(ct)).ToLookup(p => p.IngredientId);
        var preps = await db.PrepRecipes.AsNoTracking().ToListAsync(ct);

        _book = _adjust(new CostBook(
            ingredients.ToDictionary(i => i.Id, i => new IngredientCost(i.YieldPercent, [.. prices[i.Id].Select(p => new PriceEntry(p.EffectiveFrom, p.PricePerUnit))])),
            preps.ToDictionary(p => p.Id, p => p.ToCost())));
        return _book;
    }
}
