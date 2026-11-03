using Toka.Api.Features.Costing;

namespace Toka.UnitTests.Costing;

public sealed class DishCostTests
{
    private static readonly DateOnly March1 = new(2026, 3, 1);
    private static readonly DateOnly June1 = new(2026, 6, 1);

    private static readonly Guid Tuna = Guid.NewGuid();
    private static readonly Guid SeaBream = Guid.NewGuid();
    private static readonly Guid Rice = Guid.NewGuid();
    private static readonly Guid RiceVinegar = Guid.NewGuid();
    private static readonly Guid Sake = Guid.NewGuid();
    private static readonly Guid SushiRice = Guid.NewGuid();

    // Purchase prices are net, per purchase unit (kg, litre, bottle).
    private static readonly CostBook Book = new(
        new Dictionary<Guid, IngredientCost>
        {
            [Tuna] = new(YieldPercent: 80m, Prices: [new(March1, 60.00m), new(June1, 72.00m)]),
            [SeaBream] = new(YieldPercent: 45m, Prices: [new(March1, 18.00m)]),
            [Rice] = new(YieldPercent: 100m, Prices: [new(March1, 4.00m)]),
            [RiceVinegar] = new(YieldPercent: 100m, Prices: [new(March1, 6.00m)]),
            [Sake] = new(YieldPercent: 100m, Prices: [new(March1, 40.00m)]),
        },
        new Dictionary<Guid, PrepRecipeCost>
        {
            // 2 kg of seasoned sushi rice from 1.8 kg rice and 0.2 l vinegar: 7.20 + 1.20 = 8.40, so 4.20 per kg.
            [SushiRice] = new(OutputQuantity: 2m, Lines: [RecipeLine.OfIngredient(Rice, 1.8m), RecipeLine.OfIngredient(RiceVinegar, 0.2m)]),
        });

    [Fact]
    public void An_ingredient_costs_its_price_divided_by_its_yield()
    {
        // 0.1 kg of fillet needs 0.1 / 0.45 kg of whole fish at 18.00: 4.00.
        var cost = Book.CostOf([RecipeLine.OfIngredient(SeaBream, 0.1m)], March1);

        cost.Amount.ShouldBe(4.00m);
        cost.IsComplete.ShouldBeTrue();
    }

    [Fact]
    public void The_price_on_a_date_is_the_latest_one_effective_on_or_before_it()
    {
        RecipeLine[] nigiriTopping = [RecipeLine.OfIngredient(Tuna, 0.02m)];

        Book.CostOf(nigiriTopping, new DateOnly(2026, 5, 31)).Amount.ShouldBe(1.50m); // 0.02 × 60 / 0.8
        Book.CostOf(nigiriTopping, June1).Amount.ShouldBe(1.80m);                     // 0.02 × 72 / 0.8
    }

    [Fact]
    public void A_prep_recipe_is_costed_per_unit_of_what_it_makes()
    {
        var cost = Book.CostOf([RecipeLine.OfPrep(SushiRice, 0.05m)], March1);

        cost.Amount.ShouldBe(0.21m); // 0.05 kg × 4.20
    }

    [Fact]
    public void A_dish_costs_the_sum_of_its_lines()
    {
        RecipeLine[] tunaNigiriPair = [RecipeLine.OfIngredient(Tuna, 0.04m), RecipeLine.OfPrep(SushiRice, 0.05m)];

        Book.CostOf(tunaNigiriPair, March1).Amount.ShouldBe(3.21m); // 3.00 + 0.21
    }

    [Fact]
    public void A_glass_is_the_bottle_divided_by_its_pours()
    {
        // A 720 ml bottle pours seven 100 ml glasses.
        Book.CostOf([RecipeLine.OfIngredient(Sake, 1m / 7m)], March1).Amount.ShouldBe(5.71m);
    }

    [Fact]
    public void Ingredients_without_a_price_yet_make_the_cost_incomplete_and_are_named()
    {
        var book = Book with { Ingredients = new Dictionary<Guid, IngredientCost>(Book.Ingredients) { [Tuna] = new(80m, [new(June1, 72m)]) } };

        var cost = book.CostOf([RecipeLine.OfIngredient(Tuna, 0.04m), RecipeLine.OfIngredient(Rice, 0.1m)], March1);

        cost.IsComplete.ShouldBeFalse();
        cost.Unpriced.ShouldBe([Tuna]);
        cost.Amount.ShouldBe(0.40m);
    }

    [Fact]
    public void Costs_are_kept_to_cents_only_at_the_end()
    {
        // Three lines of 0.333… each: rounding per line would give 0.99, the honest total is 1.00.
        RecipeLine[] lines = [RecipeLine.OfIngredient(Rice, 1m / 12m), RecipeLine.OfIngredient(Rice, 1m / 12m), RecipeLine.OfIngredient(Rice, 1m / 12m)];

        Book.CostOf(lines, March1).Amount.ShouldBe(1.00m);
    }

    [Fact]
    public void A_prep_recipe_may_not_use_another_prep_recipe()
    {
        var nested = new PrepRecipeCost(1m, [RecipeLine.OfPrep(SushiRice, 1m)]);

        PrepRecipeCost.Validate(nested).ShouldBe(RecipeProblem.NestedPrepRecipe);
        PrepRecipeCost.Validate(Book.Preps[SushiRice]).ShouldBeNull();
    }

    [Fact]
    public void A_what_if_price_changes_costs_from_its_date_and_leaves_the_original_book_alone()
    {
        var withRise = Book.WithPrice(SeaBream, new PriceEntry(June1, 21.60m));
        RecipeLine[] fillet = [RecipeLine.OfIngredient(SeaBream, 0.1m)];

        withRise.CostOf(fillet, June1).Amount.ShouldBe(4.80m);
        withRise.CostOf(fillet, March1).Amount.ShouldBe(4.00m);
        Book.CostOf(fillet, June1).Amount.ShouldBe(4.00m);
    }

    [Fact]
    public void Food_cost_percent_is_dish_cost_over_net_price()
    {
        FoodCost.Percent(cost: 7.34m, netPrice: 22.02m).ShouldBe(33.3m);
        FoodCost.Percent(cost: 1m, netPrice: 0m).ShouldBeNull();
    }

    [Fact]
    public void Over_target_is_judged_on_the_exact_ratio_not_the_rounded_one()
    {
        FoodCost.Percent(cost: 3.004m, netPrice: 10m).ShouldBe(30.0m);
        FoodCost.Exceeds(cost: 3.004m, netPrice: 10m, targetPercent: 30m).ShouldBeTrue();
        FoodCost.Exceeds(cost: 3m, netPrice: 10m, targetPercent: 30m).ShouldBeFalse();
    }

    [Fact]
    public void A_recipe_line_for_an_unknown_prep_recipe_makes_the_cost_incomplete()
    {
        var unknownPrep = Guid.NewGuid();

        var cost = Book.CostOf([RecipeLine.OfPrep(unknownPrep, 1m)], March1);

        cost.IsComplete.ShouldBeFalse();
        cost.Unpriced.ShouldBe([unknownPrep]);
    }
}
