namespace Toka.Api.Features.Reporting;

public enum MenuClass
{
    Star,
    Ploughhorse,
    Puzzle,
    Dog,
}

/// <summary>What one Dish sold in a period: units, net, and the Cost Snapshots of the lines that had one.</summary>
public sealed record SoldDish(Guid DishId, string Name, Guid SectionId, int Units, decimal Net, decimal? Cost);

public sealed record EngineeredDish(Guid DishId, string Name, int Units, decimal PopularityPercent, decimal? AverageMargin, MenuClass? Class);

public sealed record EngineeredSection(Guid SectionId, decimal AveragePopularityPercent, decimal? AverageMargin, IReadOnlyList<EngineeredDish> Dishes);

/// <summary>
/// Menu engineering (R46): within each Menu Section, a Dish's popularity is its share of units sold,
/// set against an even share; its Contribution Margin per portion is set against the section's
/// average margin per portion. High–high is a Star, popular but thin a Ploughhorse, rare but rich a
/// Puzzle, and low–low a Dog. A Dish without Cost Snapshots has no margin and no class.
/// </summary>
public static class MenuEngineering
{
    public static IReadOnlyList<EngineeredSection> Classify(IReadOnlyList<SoldDish> sales) =>
        [.. sales.GroupBy(s => s.SectionId).Select(section =>
        {
            var dishes = section.GroupBy(s => s.DishId)
                .Select(g => new SoldDish(g.Key, g.First().Name, section.Key, g.Sum(s => s.Units), g.Sum(s => s.Net), g.All(s => s.Cost is not null) ? g.Sum(s => s.Cost) : null))
                .ToList();
            var units = dishes.Sum(d => d.Units);
            var costed = dishes.Where(d => d.Cost is not null).ToList();
            var costedUnits = costed.Sum(d => d.Units);
            decimal? averageMargin = costedUnits == 0 ? null : Round(costed.Sum(d => d.Net - d.Cost!.Value) / costedUnits);
            var evenShare = dishes.Count == 0 ? 0m : 100m / dishes.Count;

            return new EngineeredSection(section.Key, Math.Round(evenShare, 1, MidpointRounding.AwayFromZero), averageMargin, [.. dishes
                .Select(d =>
                {
                    var popularity = units == 0 ? 0m : d.Units * 100m / units;
                    decimal? margin = d.Cost is null || d.Units == 0 ? null : Round((d.Net - d.Cost.Value) / d.Units);
                    MenuClass? cls = margin is null || averageMargin is null ? null
                        : (popularity >= evenShare, margin >= averageMargin) switch
                        {
                            (true, true) => MenuClass.Star,
                            (true, false) => MenuClass.Ploughhorse,
                            (false, true) => MenuClass.Puzzle,
                            _ => MenuClass.Dog,
                        };
                    return new EngineeredDish(d.DishId, d.Name, d.Units, Math.Round(popularity, 1, MidpointRounding.AwayFromZero), margin, cls);
                })
                .OrderByDescending(d => d.Units)]);
        })];

    private static decimal Round(decimal amount) => Math.Round(amount, 2, MidpointRounding.AwayFromZero);
}
