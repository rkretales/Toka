using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Costing;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Sales;

/// <summary>An item a guest is buying: exactly one of a Dish or a Set Menu.</summary>
public sealed record SaleItem(Guid? DishId, Guid? SetMenuId, int Quantity);

public sealed record PricedSale(IReadOnlyList<SaleLine> Lines, IReadOnlyList<Guid> UnknownItems);

/// <summary>
/// Turns what a guest is buying into Sale Lines at today's menu prices: VAT split per line and the
/// Cost Snapshot taken on the sale date. Bills, Orders and Quotes all price through here.
/// </summary>
public sealed class SalesPricing(TokaDbContext db, DishCosts costs)
{
    public async Task<PricedSale> PriceAsync(IReadOnlyList<SaleItem> items, DateOnly saleDate, CancellationToken ct)
    {
        var currency = await db.RestaurantSettings.Select(s => s.Currency).SingleAsync(ct);
        var rates = await db.VatCategories.ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);

        var dishIds = items.Where(i => i.DishId is not null).Select(i => i.DishId!.Value).Distinct().ToList();
        var setMenuIds = items.Where(i => i.SetMenuId is not null).Select(i => i.SetMenuId!.Value).Distinct().ToList();
        var dishes = await db.Dishes.AsNoTracking().Where(d => dishIds.Contains(d.Id) && !d.IsArchived).ToDictionaryAsync(d => d.Id, ct);
        var setMenus = await db.SetMenus.AsNoTracking().Where(s => setMenuIds.Contains(s.Id) && !s.IsArchived).ToDictionaryAsync(s => s.Id, ct);

        var costedDishIds = dishIds.Concat(setMenus.Values.SelectMany(s => s.Courses).Select(c => c.DishId)).Distinct().ToList();
        var dishCosts = await costs.OnAsync(costedDishIds, saleDate, ct);

        var lines = new List<SaleLine>();
        var unknown = new List<Guid>();
        foreach (var item in items)
        {
            if (item.DishId is { } dishId && dishes.TryGetValue(dishId, out var dish))
            {
                var unitCost = dishCosts.TryGetValue(dish.Id, out var c) ? c.Amount : (decimal?)null;
                lines.Add(Line(lines.Count + 1, SaleLineKind.Dish, dish.Id, dish.Name.En, item.Quantity, dish.GrossPrice, rates[dish.VatCategoryCode], unitCost, currency));
            }
            else if (item.SetMenuId is { } setMenuId && setMenus.TryGetValue(setMenuId, out var setMenu))
            {
                // R9: a Set Menu costs the sum of its Courses; unknown if any Course has no Recipe.
                var unitCost = setMenu.Courses.All(course => dishCosts.ContainsKey(course.DishId))
                    ? setMenu.Courses.Sum(course => dishCosts[course.DishId].Amount)
                    : (decimal?)null;
                lines.Add(Line(lines.Count + 1, SaleLineKind.SetMenu, setMenu.Id, setMenu.Name.En, item.Quantity, setMenu.GrossPricePerGuest, rates[setMenu.VatCategoryCode], unitCost, currency));
            }
            else
            {
                unknown.Add(item.DishId ?? item.SetMenuId ?? Guid.Empty);
            }
        }

        return new PricedSale(lines, unknown);
    }

    /// <summary>A Sale Line for a quantity at a VAT-inclusive unit price, split per line (R1).</summary>
    public static SaleLine Line(int position, SaleLineKind kind, Guid? itemId, string name, int quantity, decimal unitGross, decimal ratePercent, decimal? unitCost, string currency)
    {
        var split = Vat.Split(new Money(unitGross * quantity, currency), ratePercent);
        return new SaleLine
        {
            Position = position,
            Kind = kind,
            ItemId = itemId,
            Name = name,
            Quantity = quantity,
            UnitGross = unitGross,
            Gross = split.Gross.Amount,
            Net = split.Net.Amount,
            Vat = split.Vat.Amount,
            VatRatePercent = ratePercent,
            CostSnapshot = unitCost is null ? null : Math.Round(unitCost.Value * quantity, 2, MidpointRounding.AwayFromZero),
        };
    }
}
