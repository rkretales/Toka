using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Costing;

/// <summary>Margin Alerts (R11) and the price-impact preview shown before a new price is saved.</summary>
public static class MarginEndpoints
{
    public sealed record Alert(string Kind, Guid Id, LocalizedText Name, decimal FoodCostPercent, decimal TargetFoodCostPercent);

    public sealed record PreviewRequest([property: Range(typeof(decimal), "0", "100000")] decimal PricePerUnit, DateOnly EffectiveFrom);

    public sealed record Affected(
        string Kind,
        Guid Id,
        LocalizedText Name,
        decimal? FoodCostPercentBefore,
        decimal? FoodCostPercentAfter,
        decimal TargetFoodCostPercent,
        bool CrossesTarget);

    public sealed record Preview(DateOnly EffectiveFrom, IReadOnlyList<Affected> Affected);

    public static RouteGroupBuilder MapMarginEndpoints(this RouteGroupBuilder costing)
    {
        costing.MapGet("/alerts", AlertsAsync);
        costing.MapPost("/ingredients/{id:guid}/prices/preview", PreviewAsync);
        return costing;
    }

    private static async Task<Ok<List<Alert>>> AlertsAsync(TokaDbContext db, RestaurantClock clock, DishCosts costs, CancellationToken ct)
    {
        var report = await CostReports.BuildAsync(db, costs, await clock.TodayAsync(ct), ct);
        var alerts = report.Dishes
            .Where(d => d.OverTarget)
            .Select(d => new Alert("dish", d.DishId, d.Name, d.FoodCostPercent!.Value, d.TargetFoodCostPercent))
            .Concat(report.SetMenus.Where(s => s.OverTarget).Select(s => new Alert("set-menu", s.SetMenuId, s.Name, s.FoodCostPercent!.Value, s.TargetFoodCostPercent)))
            .OrderByDescending(a => a.FoodCostPercent - a.TargetFoodCostPercent)
            .ToList();
        return TypedResults.Ok(alerts);
    }

    private static async Task<IResult> PreviewAsync(Guid id, PreviewRequest request, TokaDbContext db, DishCosts costs, CancellationToken ct)
    {
        if (!await db.Ingredients.AnyAsync(i => i.Id == id, ct))
        {
            return Problems.NotFound("costing.ingredient_not_found", "There is no ingredient with that id.");
        }

        var before = await CostReports.BuildAsync(db, costs, request.EffectiveFrom, ct);
        var after = await CostReports.BuildAsync(db, costs.WithPrice(id, new PriceEntry(request.EffectiveFrom, request.PricePerUnit)), request.EffectiveFrom, ct);

        var dishesAfter = after.Dishes.ToDictionary(d => d.DishId);
        var setMenusAfter = after.SetMenus.ToDictionary(s => s.SetMenuId);
        var dishes = before.Dishes
            .Select(b => (Before: b, After: dishesAfter[b.DishId]))
            .Where(pair => pair.Before.Cost != pair.After.Cost)
            .Select(pair => new Affected("dish", pair.Before.DishId, pair.Before.Name, pair.Before.FoodCostPercent, pair.After.FoodCostPercent, pair.Before.TargetFoodCostPercent, !pair.Before.OverTarget && pair.After.OverTarget));
        var setMenus = before.SetMenus
            .Select(b => (Before: b, After: setMenusAfter[b.SetMenuId]))
            .Where(pair => pair.Before.Cost != pair.After.Cost)
            .Select(pair => new Affected("set-menu", pair.Before.SetMenuId, pair.Before.Name, pair.Before.FoodCostPercent, pair.After.FoodCostPercent, pair.Before.TargetFoodCostPercent, !pair.Before.OverTarget && pair.After.OverTarget));

        return TypedResults.Ok(new Preview(request.EffectiveFrom, [.. dishes.Concat(setMenus).OrderByDescending(a => a.CrossesTarget).ThenByDescending(a => a.FoodCostPercentAfter)]));
    }
}
