using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Menu;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Costing;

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

public sealed record SetMenuCostRow(
    Guid SetMenuId,
    LocalizedText Name,
    decimal NetPrice,
    decimal? Cost,
    bool CostIsComplete,
    decimal? FoodCostPercent,
    decimal TargetFoodCostPercent,
    bool OverTarget);

public sealed record CostReport(DateOnly On, IReadOnlyList<DishCostRow> Dishes, IReadOnlyList<SetMenuCostRow> SetMenus);

/// <summary>Builds the Dish and Set Menu cost report used by the costing screen and Margin Alerts.</summary>
internal static class CostReports
{
    public static async Task<CostReport> BuildAsync(TokaDbContext db, DishCosts costs, DateOnly on, CancellationToken ct)
    {
        var settings = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
        var rates = await db.VatCategories.AsNoTracking().ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);
        var dishes = await (
            from dish in db.Dishes.AsNoTracking()
            join section in db.MenuSections on dish.SectionId equals section.Id
            where !dish.IsArchived
            orderby section.Kind, section.SortOrder, dish.SortOrder
            select new { Dish = dish, section.Kind }).ToListAsync(ct);
        var dishCosts = await costs.OnAsync([.. dishes.Select(d => d.Dish.Id)], on, ct);

        decimal NetOf(decimal gross, string vatCategory) => Vat.Split(new Money(gross, settings.Currency), rates[vatCategory]).Net.Amount;

        var dishRows = dishes.Select(d =>
        {
            var net = NetOf(d.Dish.GrossPrice, d.Dish.VatCategoryCode);
            var target = d.Dish.TargetFoodCostPercent ?? settings.TargetFoodCostPercentFor(d.Kind);
            var cost = dishCosts.GetValueOrDefault(d.Dish.Id);
            var percent = cost is null ? null : FoodCost.Percent(cost.Amount, net);
            var over = cost is not null && FoodCost.Exceeds(cost.Amount, net, target);
            return new DishCostRow(d.Dish.Id, d.Dish.Name, d.Kind, net, cost is not null, cost?.Amount, cost?.IsComplete ?? false, percent, target, over);
        }).ToList();

        var setMenus = await db.SetMenus.AsNoTracking().Where(s => !s.IsArchived).OrderBy(s => s.GrossPricePerGuest).ToListAsync(ct);
        var courseDishIds = setMenus.SelectMany(s => s.Courses).Select(c => c.DishId).Distinct().ToList();
        var courseCosts = await costs.OnAsync(courseDishIds, on, ct);
        var setMenuRows = setMenus.Select(s =>
        {
            var net = NetOf(s.GrossPricePerGuest, s.VatCategoryCode);
            var target = settings.TargetFoodCostPercentFor(MenuKind.Food);
            // R9: a Set Menu costs the sum of its Courses; unknown if any Course has no Recipe.
            var costed = s.Courses.All(c => courseCosts.ContainsKey(c.DishId));
            decimal? cost = costed ? s.Courses.Sum(c => courseCosts[c.DishId].Amount) : null;
            var complete = costed && s.Courses.All(c => courseCosts[c.DishId].IsComplete);
            var percent = cost is null ? null : FoodCost.Percent(cost.Value, net);
            var over = cost is not null && FoodCost.Exceeds(cost.Value, net, target);
            return new SetMenuCostRow(s.Id, s.Name, net, cost, complete, percent, target, over);
        }).ToList();

        return new CostReport(on, dishRows, setMenuRows);
    }
}
