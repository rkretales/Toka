namespace Toka.Api.Features.Costing;

/// <summary>A purchase price for an Ingredient, net of VAT, per purchase unit, from a date onward.</summary>
public sealed record PriceEntry(DateOnly EffectiveFrom, decimal PricePerUnit);

/// <summary>What costing needs to know about an Ingredient: its Yield and its Price History.</summary>
public sealed record IngredientCost(decimal YieldPercent, IReadOnlyList<PriceEntry> Prices)
{
    /// <summary>R6: the latest price effective on or before the date, or null if none yet.</summary>
    public decimal? PriceOn(DateOnly date) =>
        Prices.Where(p => p.EffectiveFrom <= date).OrderByDescending(p => p.EffectiveFrom).Select(p => (decimal?)p.PricePerUnit).FirstOrDefault();

    /// <summary>R7: the cost of one purchase unit of what is actually usable after trimming.</summary>
    public decimal? UsableUnitCostOn(DateOnly date) => PriceOn(date) / (YieldPercent / 100m);
}

/// <summary>One line of a Recipe: a quantity of an Ingredient (in its purchase unit) or of a Prep Recipe (in its output unit).</summary>
public sealed record RecipeLine(Guid? IngredientId, Guid? PrepRecipeId, decimal Quantity)
{
    public static RecipeLine OfIngredient(Guid ingredientId, decimal quantity) => new(ingredientId, null, quantity);

    public static RecipeLine OfPrep(Guid prepRecipeId, decimal quantity) => new(null, prepRecipeId, quantity);
}

public enum RecipeProblem
{
    NestedPrepRecipe,
}

/// <summary>A Prep Recipe as costing sees it: what it makes and from what.</summary>
public sealed record PrepRecipeCost(decimal OutputQuantity, IReadOnlyList<RecipeLine> Lines)
{
    /// <summary>R8: Prep Recipes are one level deep, so a Prep Recipe is made from Ingredients only.</summary>
    public static RecipeProblem? Validate(PrepRecipeCost prep) =>
        prep.Lines.Any(l => l.PrepRecipeId is not null) ? RecipeProblem.NestedPrepRecipe : null;
}

/// <summary>A Dish Cost. Incomplete when some Ingredients have no price yet on that date.</summary>
public sealed record DishCost(decimal Amount, IReadOnlyList<Guid> Unpriced)
{
    public bool IsComplete => Unpriced.Count == 0;
}

/// <summary>
/// Everything needed to cost a Recipe on a date: Ingredients with their Price History and the
/// Prep Recipes Dishes may use. Pure: callers load it once and cost many Recipes from it.
/// </summary>
public sealed record CostBook(IReadOnlyDictionary<Guid, IngredientCost> Ingredients, IReadOnlyDictionary<Guid, PrepRecipeCost> Preps)
{
    public static readonly CostBook Empty = new(new Dictionary<Guid, IngredientCost>(), new Dictionary<Guid, PrepRecipeCost>());

    /// <summary>The same book with one more price for an Ingredient, for "what if" previews. Replaces a price on the same day.</summary>
    public CostBook WithPrice(Guid ingredientId, PriceEntry price)
    {
        var ingredients = new Dictionary<Guid, IngredientCost>(Ingredients);
        if (ingredients.TryGetValue(ingredientId, out var ingredient))
        {
            ingredients[ingredientId] = ingredient with { Prices = [.. ingredient.Prices.Where(p => p.EffectiveFrom != price.EffectiveFrom), price] };
        }

        return this with { Ingredients = ingredients };
    }

    /// <summary>The cost of one portion made from these lines, rounded to cents once at the end.</summary>
    public DishCost CostOf(IEnumerable<RecipeLine> lines, DateOnly on)
    {
        var unpriced = new List<Guid>();
        var total = Sum(lines, on, unpriced);
        return new DishCost(Math.Round(total, 2, MidpointRounding.AwayFromZero), [.. unpriced.Distinct()]);
    }

    private decimal Sum(IEnumerable<RecipeLine> lines, DateOnly on, List<Guid> unpriced)
    {
        var total = 0m;
        foreach (var line in lines)
        {
            if (line.IngredientId is { } ingredientId)
            {
                var unitCost = Ingredients.TryGetValue(ingredientId, out var ingredient) ? ingredient.UsableUnitCostOn(on) : null;
                if (unitCost is null)
                {
                    unpriced.Add(ingredientId);
                    continue;
                }

                total += line.Quantity * unitCost.Value;
            }
            else if (line.PrepRecipeId is { } prepId)
            {
                if (!Preps.TryGetValue(prepId, out var prep))
                {
                    // An unknown Prep Recipe cannot be costed; say so rather than count it as free.
                    unpriced.Add(prepId);
                    continue;
                }

                total += line.Quantity * Sum(prep.Lines, on, unpriced) / prep.OutputQuantity;
            }
        }

        return total;
    }
}

public static class FoodCost
{
    /// <summary>R2: Dish Cost as a percentage of Net Price, to one decimal; null when there is no price.</summary>
    public static decimal? Percent(decimal cost, decimal netPrice) =>
        netPrice <= 0 ? null : Math.Round(cost / netPrice * 100m, 1, MidpointRounding.AwayFromZero);

    /// <summary>R11 on the exact ratio, so 30.04% against a 30% target is over even though it displays as 30.0%.</summary>
    public static bool Exceeds(decimal cost, decimal netPrice, decimal targetPercent) =>
        netPrice > 0 && cost / netPrice * 100m > targetPercent;
}
