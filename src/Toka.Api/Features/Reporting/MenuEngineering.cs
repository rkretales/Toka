namespace Toka.Api.Features.Reporting;

public enum MenuClass
{
    Star,
    Ploughhorse,
    Puzzle,
    Dog,
}

/// <summary>One sold line of a Dish: units, net, and its Cost Snapshot when it had one.</summary>
public sealed record SoldDish(Guid DishId, string Name, Guid SectionId, int Units, decimal Net, decimal? Cost);

/// <summary>A Dish on the menu in the period, sold or not.</summary>
public sealed record OfferedDish(Guid DishId, string Name, Guid SectionId);

public sealed record EngineeredDish(Guid DishId, string Name, int Units, decimal PopularityPercent, decimal? AverageMargin, MenuClass? Class);

public sealed record EngineeredSection(Guid SectionId, decimal AveragePopularityPercent, decimal? AverageMargin, IReadOnlyList<EngineeredDish> Dishes);

/// <summary>
/// Menu engineering (R46): within each Menu Section, a Dish's popularity is its share of units sold,
/// set against an even share; its Contribution Margin per portion, from the lines that carry a Cost
/// Snapshot, is set against the section's average. High–high is a Star, popular but thin a
/// Ploughhorse, rare but rich a Puzzle, low–low a Dog; a Dish on the menu that sold nothing is a Dog.
/// Classes need a comparison, so a section with one Dish, or a Dish never costed, has none.
/// </summary>
public static class MenuEngineering
{
    public static IReadOnlyList<EngineeredSection> Classify(IReadOnlyList<SoldDish> sales, IReadOnlyList<OfferedDish>? offered = null)
    {
        var names = (offered ?? []).Concat(sales.Select(s => new OfferedDish(s.DishId, s.Name, s.SectionId))).DistinctBy(d => d.DishId).ToList();
        var lines = sales.ToLookup(s => s.DishId);

        return [.. names.GroupBy(d => d.SectionId).Select(section =>
        {
            var dishes = section.Select(d =>
            {
                var sold = lines[d.DishId].ToList();
                var costed = sold.Where(s => s.Cost is not null).ToList();
                var costedUnits = costed.Sum(s => s.Units);
                return (Dish: d, Units: sold.Sum(s => s.Units), CostedUnits: costedUnits, Margin: costed.Sum(s => s.Net - s.Cost!.Value));
            }).ToList();

            var units = dishes.Sum(d => d.Units);
            var costedUnits = dishes.Sum(d => d.CostedUnits);
            decimal? averageMargin = costedUnits == 0 ? null : Round(dishes.Sum(d => d.Margin) / costedUnits);
            var evenShare = Math.Round(100m / dishes.Count, 1, MidpointRounding.AwayFromZero);
            var comparable = dishes.Count >= 2;

            return new EngineeredSection(section.Key, evenShare, averageMargin, [.. dishes
                .Select(d =>
                {
                    var popularity = units == 0 ? 0m : Math.Round(d.Units * 100m / units, 1, MidpointRounding.AwayFromZero);
                    decimal? margin = d.CostedUnits == 0 ? null : Round(d.Margin / d.CostedUnits);
                    MenuClass? cls = !comparable ? null
                        : d.Units == 0 ? MenuClass.Dog
                        : margin is null || averageMargin is null ? null
                        : (popularity >= evenShare, margin >= averageMargin) switch
                        {
                            (true, true) => MenuClass.Star,
                            (true, false) => MenuClass.Ploughhorse,
                            (false, true) => MenuClass.Puzzle,
                            _ => MenuClass.Dog,
                        };
                    return new EngineeredDish(d.Dish.DishId, d.Dish.Name, d.Units, popularity, margin, cls);
                })
                .OrderByDescending(d => d.Units)
                .ThenBy(d => d.Name, StringComparer.Ordinal)]);
        })];
    }

    private static decimal Round(decimal amount) => Math.Round(amount, 2, MidpointRounding.AwayFromZero);
}
