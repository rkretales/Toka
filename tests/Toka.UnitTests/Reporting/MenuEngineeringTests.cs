using Toka.Api.Features.Reporting;

namespace Toka.UnitTests.Reporting;

public sealed class MenuEngineeringTests
{
    private static readonly Guid Grill = Guid.NewGuid();
    private static readonly Guid Sweets = Guid.NewGuid();

    // Four grilled dishes, one per quadrant: units and margin per portion against the section's averages.
    private static readonly Guid Wagyu = Guid.NewGuid(), Cod = Guid.NewGuid(), Yakitori = Guid.NewGuid(), Tempura = Guid.NewGuid();

    private static IReadOnlyList<SoldDish> Sales() =>
    [
        new(Wagyu, "Wagyu", Grill, Units: 40, Net: 40 * 53.21m, Cost: 40 * 30m),     // popular, high margin → Star
        new(Yakitori, "Yakitori", Grill, Units: 50, Net: 50 * 12.84m, Cost: 50 * 4m),  // popular, low margin → Ploughhorse
        new(Cod, "Black cod", Grill, Units: 6, Net: 6 * 31.19m, Cost: 6 * 8m),        // rarely sold, high margin → Puzzle
        new(Tempura, "Tempura", Grill, Units: 4, Net: 4 * 20m, Cost: 4 * 12m),         // rarely sold, low margin → Dog
        new(Guid.NewGuid(), "Warabi mochi", Sweets, Units: 10, Net: 82.57m, Cost: 15m),
    ];

    [Fact]
    public void Dishes_split_into_four_classes_against_their_section_averages()
    {
        var report = MenuEngineering.Classify(Sales());
        var grill = report.Single(s => s.SectionId == Grill);

        grill.Dishes.Single(d => d.DishId == Wagyu).Class.ShouldBe(MenuClass.Star);
        grill.Dishes.Single(d => d.DishId == Yakitori).Class.ShouldBe(MenuClass.Ploughhorse);
        grill.Dishes.Single(d => d.DishId == Cod).Class.ShouldBe(MenuClass.Puzzle);
        grill.Dishes.Single(d => d.DishId == Tempura).Class.ShouldBe(MenuClass.Dog);
    }

    [Fact]
    public void Popularity_is_the_share_of_units_and_margin_is_net_minus_cost_per_portion()
    {
        var grill = MenuEngineering.Classify(Sales()).Single(s => s.SectionId == Grill);
        var wagyu = grill.Dishes.Single(d => d.DishId == Wagyu);

        wagyu.PopularityPercent.ShouldBe(40.0m); // 40 of 100 grilled dishes
        wagyu.AverageMargin.ShouldBe(23.21m);
        grill.AveragePopularityPercent.ShouldBe(25.0m); // an even share among four dishes
        grill.AverageMargin.ShouldBe(15.42m); // all grilled margin ÷ all grilled units
    }

    [Fact]
    public void A_dish_on_the_menu_that_sold_nothing_is_a_dog_and_shares_the_even_split()
    {
        var unsold = new OfferedDish(Guid.NewGuid(), "Grilled aubergine", Grill);

        var grill = MenuEngineering.Classify(Sales(), [unsold]).Single(s => s.SectionId == Grill);

        grill.Dishes.Single(d => d.Name == "Grilled aubergine").Class.ShouldBe(MenuClass.Dog);
        grill.AveragePopularityPercent.ShouldBe(20.0m); // five dishes on the menu now
    }

    [Fact]
    public void A_dish_costed_part_way_through_the_period_takes_its_margin_from_the_costed_lines()
    {
        var sales = Sales().Append(new SoldDish(Wagyu, "Wagyu", Grill, Units: 10, Net: 532.10m, Cost: null)).ToList();

        var wagyu = MenuEngineering.Classify(sales).Single(s => s.SectionId == Grill).Dishes.Single(d => d.DishId == Wagyu);

        wagyu.AverageMargin.ShouldBe(23.21m);
        wagyu.Units.ShouldBe(50);
        wagyu.Class.ShouldBe(MenuClass.Star);
    }

    [Fact]
    public void A_section_with_one_dish_has_nothing_to_compare_it_with()
    {
        MenuEngineering.Classify(Sales()).Single(s => s.SectionId == Sweets).Dishes.Single().Class.ShouldBeNull();
    }

    [Fact]
    public void A_dish_sold_without_a_cost_counts_for_popularity_but_has_no_margin()
    {
        var sales = Sales().Append(new SoldDish(Guid.NewGuid(), "Wagyu special", Grill, Units: 5, Net: 300m, Cost: null)).ToList();
        var special = MenuEngineering.Classify(sales).Single(s => s.SectionId == Grill).Dishes.Single(d => d.Name == "Wagyu special");

        special.AverageMargin.ShouldBeNull();
        special.Class.ShouldBeNull();
        special.PopularityPercent.ShouldBe(4.8m); // 5 of 105
    }
}
