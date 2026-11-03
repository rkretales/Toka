using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;
using U = Toka.Api.Features.Costing.PurchaseUnit;

namespace Toka.Api.Features.Costing;

/// <summary>
/// Demo Ingredients, Price History and Recipes for the demo menu. Tuna and sea bream rise about
/// 75 days before today, which pushes several dishes over their target food cost: the Margin
/// Alerts and the menu-engineering chart have a story to tell.
/// </summary>
public static class DemoCostingSeeder
{
    private sealed record DemoIngredient(string Name, U Unit, decimal YieldPercent, decimal Price, decimal? RaisedPrice = null);

    private static readonly DemoIngredient[] Ingredients =
    [
        new("Bluefin tuna loin", U.Kg, 85, 85m, RaisedPrice: 104m),
        new("Sea bream, whole", U.Kg, 45, 18m, RaisedPrice: 22.50m),
        new("Salmon fillet", U.Kg, 90, 22m),
        new("Hokkaido scallops", U.Kg, 100, 38m),
        new("Sweet shrimp", U.Kg, 70, 42m),
        new("Snow crab meat", U.Kg, 100, 64m),
        new("Sea urchin, 100 g tray", U.Piece, 100, 34m),
        new("Salmon roe", U.Kg, 100, 95m),
        new("Black cod fillet", U.Kg, 95, 36m),
        new("Wagyu sirloin", U.Kg, 90, 140m),
        new("Tiger prawns", U.Kg, 75, 24m),
        new("Chicken thigh", U.Kg, 100, 9.50m),
        new("Silken tofu", U.Kg, 100, 4.20m),
        new("Eggs", U.Piece, 100, 0.32m),
        new("Koshihikari rice", U.Kg, 100, 4.20m),
        new("Rice vinegar", U.Litre, 100, 6m),
        new("Kombu", U.Kg, 100, 48m),
        new("Katsuobushi", U.Kg, 100, 72m),
        new("White miso", U.Kg, 100, 11m),
        new("Red miso", U.Kg, 100, 9m),
        new("Soy sauce", U.Litre, 100, 7.50m),
        new("Sesame paste", U.Kg, 100, 16m),
        new("Wasabi root", U.Kg, 100, 180m),
        new("Mixed mushrooms", U.Kg, 90, 14m),
        new("Soba noodles", U.Kg, 100, 8m),
        new("Daikon", U.Kg, 85, 2.20m),
        new("Cucumber", U.Kg, 90, 2.50m),
        new("Avocado", U.Piece, 75, 1.10m),
        new("Edamame", U.Kg, 60, 6m),
        new("Nori sheets", U.Piece, 100, 0.12m),
        new("Tempura flour", U.Kg, 100, 3.50m),
        new("Matcha ice cream base", U.Litre, 100, 12m),
        new("Yuzu", U.Kg, 50, 28m),
        new("Bracken starch", U.Kg, 100, 30m),
        new("Kinako", U.Kg, 100, 12m),
        new("Bento box", U.Piece, 100, 1.40m),
        new("Junmai daiginjo, 720 ml", U.Bottle, 100, 19m),
        new("Junmai, 1.8 l", U.Bottle, 100, 26m),
        new("Riesling", U.Bottle, 100, 11m),
        new("Champagne", U.Bottle, 100, 26m),
        new("Gyokuro leaves", U.Kg, 100, 160m),
        new("Hojicha leaves", U.Kg, 100, 45m),
        new("Mineral water, 750 ml", U.Bottle, 100, 0.90m),
        new("Soda water", U.Bottle, 100, 0.90m),
    ];

    private static readonly (string Name, decimal Output, U Unit, (string Ingredient, decimal Qty)[] Lines)[] Preps =
    [
        ("Sushi rice", 2m, U.Kg, [("Koshihikari rice", 1.8m), ("Rice vinegar", 0.2m)]),
        ("Dashi", 5m, U.Litre, [("Kombu", 0.05m), ("Katsuobushi", 0.1m)]),
    ];

    // Dish (English name) → lines. A name in Preps is a Prep Recipe; anything else is an Ingredient.
    private static readonly (string Dish, (string Item, decimal Qty)[] Lines)[] DishRecipes =
    [
        ("Sesame tofu", [("Sesame paste", 0.03m), ("Silken tofu", 0.05m), ("Wasabi root", 0.002m)]),
        ("Chawanmushi with snow crab", [("Eggs", 2m), ("Snow crab meat", 0.03m), ("Dashi", 0.15m)]),
        ("Agedashi tofu", [("Silken tofu", 0.15m), ("Tempura flour", 0.02m), ("Dashi", 0.1m), ("Daikon", 0.05m)]),
        ("Seasonal pickles", [("Daikon", 0.08m), ("Cucumber", 0.06m)]),
        ("Edamame", [("Edamame", 0.15m)]),
        ("Sea bream, kelp-cured", [("Sea bream, whole", 0.13m), ("Kombu", 0.01m), ("Soy sauce", 0.01m)]),
        ("Bluefin tuna, lean and medium-fatty", [("Bluefin tuna loin", 0.08m), ("Wasabi root", 0.003m), ("Soy sauce", 0.01m)]),
        ("Hokkaido scallop", [("Hokkaido scallops", 0.1m), ("Yuzu", 0.01m)]),
        ("Sashimi, five kinds", [("Bluefin tuna loin", 0.04m), ("Sea bream, whole", 0.05m), ("Salmon fillet", 0.04m), ("Hokkaido scallops", 0.03m), ("Sweet shrimp", 0.03m), ("Wasabi root", 0.003m)]),
        ("Salmon nigiri", [("Salmon fillet", 0.03m), ("Sushi rice", 0.04m)]),
        ("Sea bream nigiri", [("Sea bream, whole", 0.03m), ("Sushi rice", 0.04m)]),
        ("Medium-fatty tuna nigiri", [("Bluefin tuna loin", 0.035m), ("Sushi rice", 0.04m)]),
        ("Sweet shrimp nigiri", [("Sweet shrimp", 0.04m), ("Sushi rice", 0.04m)]),
        ("Sea urchin gunkan", [("Sea urchin, 100 g tray", 0.15m), ("Sushi rice", 0.04m), ("Nori sheets", 1m)]),
        ("Black cod, saikyo miso", [("Black cod fillet", 0.18m), ("White miso", 0.05m)]),
        ("Wagyu sirloin over charcoal", [("Wagyu sirloin", 0.12m), ("Wasabi root", 0.002m)]),
        ("Prawn and vegetable tempura", [("Tiger prawns", 0.12m), ("Tempura flour", 0.05m), ("Eggs", 1m), ("Mixed mushrooms", 0.05m)]),
        ("Chicken thigh yakitori", [("Chicken thigh", 0.15m), ("Soy sauce", 0.02m)]),
        ("Clay-pot rice with autumn mushrooms", [("Koshihikari rice", 0.3m), ("Mixed mushrooms", 0.15m), ("Dashi", 0.3m), ("Soy sauce", 0.02m)]),
        ("Cold soba", [("Soba noodles", 0.12m), ("Dashi", 0.2m), ("Soy sauce", 0.03m)]),
        ("Red miso soup", [("Red miso", 0.02m), ("Dashi", 0.18m), ("Silken tofu", 0.02m)]),
        ("Warabi mochi", [("Bracken starch", 0.04m), ("Kinako", 0.01m)]),
        ("Matcha ice cream", [("Matcha ice cream base", 0.12m)]),
        ("Yuzu sorbet", [("Yuzu", 0.03m)]),
        ("Kaiseki bento", [("Salmon fillet", 0.05m), ("Sea bream, whole", 0.04m), ("Eggs", 1m), ("Silken tofu", 0.05m), ("Koshihikari rice", 0.2m), ("Mixed mushrooms", 0.05m), ("Sesame paste", 0.01m), ("Bento box", 1m)]),
        ("Salmon and roe bento", [("Salmon fillet", 0.12m), ("Salmon roe", 0.02m), ("Koshihikari rice", 0.2m), ("Bento box", 1m)]),
        ("Chirashi", [("Bluefin tuna loin", 0.02m), ("Salmon fillet", 0.03m), ("Sea bream, whole", 0.03m), ("Sweet shrimp", 0.01m), ("Eggs", 1m), ("Sushi rice", 0.25m), ("Bento box", 1m)]),
        ("Nigiri platter, twelve pieces", [("Bluefin tuna loin", 0.04m), ("Salmon fillet", 0.05m), ("Sea bream, whole", 0.04m), ("Sweet shrimp", 0.03m), ("Sushi rice", 0.24m), ("Bento box", 1m)]),
        ("Vegetable maki platter", [("Cucumber", 0.05m), ("Avocado", 1m), ("Daikon", 0.03m), ("Mixed mushrooms", 0.03m), ("Sushi rice", 0.25m), ("Nori sheets", 3m), ("Sesame paste", 0.005m), ("Bento box", 1m)]),
        ("Junmai daiginjo, glass 100 ml", [("Junmai daiginjo, 720 ml", 1m / 7m)]),
        ("Junmai daiginjo, bottle 720 ml", [("Junmai daiginjo, 720 ml", 1m)]),
        ("Junmai, warm, carafe 180 ml", [("Junmai, 1.8 l", 0.1m)]),
        ("Sake pairing, five glasses", [("Junmai daiginjo, 720 ml", 0.5m), ("Junmai, 1.8 l", 0.2m)]),
        ("Riesling, glass", [("Riesling", 1m / 6m)]),
        ("Champagne, glass", [("Champagne", 1m / 6m)]),
        ("Gyokuro, pot", [("Gyokuro leaves", 0.008m)]),
        ("Hojicha, pot", [("Hojicha leaves", 0.006m)]),
        ("Yuzu soda", [("Soda water", 1m), ("Yuzu", 0.01m)]),
        ("Still or sparkling water, 750 ml", [("Mineral water, 750 ml", 1m)]),
    ];

    /// <summary>The day the demo price history starts, relative to today: before the oldest demo sale.</summary>
    public const int HistoryDays = 200;

    public const int PriceRiseDaysAgo = 75;

    /// <summary>Seeds once; does nothing if any Ingredient exists. Needs the demo menu.</summary>
    public static async Task SeedAsync(TokaDbContext db, DateOnly today, CancellationToken ct)
    {
        if (await db.Ingredients.AnyAsync(ct))
        {
            return;
        }

        var ingredients = new Dictionary<string, Ingredient>();
        foreach (var demo in Ingredients)
        {
            var ingredient = new Ingredient { Name = demo.Name, Unit = demo.Unit, YieldPercent = demo.YieldPercent };
            db.Ingredients.Add(ingredient);
            ingredients[demo.Name] = ingredient;
            db.IngredientPrices.Add(new IngredientPrice { IngredientId = ingredient.Id, EffectiveFrom = today.AddDays(-HistoryDays), PricePerUnit = demo.Price });
            if (demo.RaisedPrice is { } raised)
            {
                db.IngredientPrices.Add(new IngredientPrice { IngredientId = ingredient.Id, EffectiveFrom = today.AddDays(-PriceRiseDaysAgo), PricePerUnit = raised });
            }
        }

        var preps = new Dictionary<string, PrepRecipe>();
        foreach (var (name, output, unit, lines) in Preps)
        {
            var prep = new PrepRecipe { Name = name, OutputQuantity = output, OutputUnit = unit };
            prep.ReplaceLines(lines.Select(l => RecipeLine.OfIngredient(ingredients[l.Ingredient].Id, l.Qty)));
            db.PrepRecipes.Add(prep);
            preps[name] = prep;
        }

        var dishIds = await db.Dishes.ToDictionaryAsync(d => d.Name.En, d => d.Id, ct);
        foreach (var (dish, lines) in DishRecipes)
        {
            var recipe = new DishRecipe { DishId = dishIds[dish] };
            recipe.ReplaceLines(lines.Select(l => preps.TryGetValue(l.Item, out var prep)
                ? RecipeLine.OfPrep(prep.Id, l.Qty)
                : RecipeLine.OfIngredient(ingredients[l.Item].Id, l.Qty)));
            db.DishRecipes.Add(recipe);
        }

        await db.SaveChangesAsync(ct);
    }
}
