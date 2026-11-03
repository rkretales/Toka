namespace Toka.Api.Features.Costing;

/// <summary>A stored Recipe line: a quantity of exactly one Ingredient or Prep Recipe.</summary>
public sealed class RecipeLineEntity
{
    public int Position { get; init; }

    public Guid? IngredientId { get; init; }

    public Guid? PrepRecipeId { get; init; }

    public decimal Quantity { get; init; }

    public RecipeLine ToLine() => new(IngredientId, PrepRecipeId, Quantity);
}

/// <summary>A base preparation (sushi rice, dashi, tare) made from Ingredients and used by Recipes.</summary>
public sealed class PrepRecipe
{
    private readonly List<RecipeLineEntity> _lines = [];

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required string Name { get; set; }

    public decimal OutputQuantity { get; set; }

    public PurchaseUnit OutputUnit { get; set; }

    public IReadOnlyList<RecipeLineEntity> Lines => _lines;

    public void ReplaceLines(IEnumerable<RecipeLine> lines) => Recipes.Replace(_lines, lines);

    public PrepRecipeCost ToCost() => new(OutputQuantity, [.. _lines.Select(l => l.ToLine())]);
}

/// <summary>The Recipe for one portion of a Dish.</summary>
public sealed class DishRecipe
{
    private readonly List<RecipeLineEntity> _lines = [];

    public Guid DishId { get; init; }

    public IReadOnlyList<RecipeLineEntity> Lines => _lines;

    public void ReplaceLines(IEnumerable<RecipeLine> lines) => Recipes.Replace(_lines, lines);
}

internal static class Recipes
{
    public static void Replace(List<RecipeLineEntity> target, IEnumerable<RecipeLine> lines)
    {
        target.Clear();
        target.AddRange(lines.Select((l, i) => new RecipeLineEntity { Position = i + 1, IngredientId = l.IngredientId, PrepRecipeId = l.PrepRecipeId, Quantity = l.Quantity }));
    }
}
