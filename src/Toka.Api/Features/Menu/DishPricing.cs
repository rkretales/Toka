using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Menu;

/// <summary>The restaurant currency and VAT rates needed to show a Dish's gross and net price.</summary>
internal sealed class DishPricing(string currency, IReadOnlyDictionary<string, decimal> ratePercentByCategory)
{
    public static async Task<DishPricing> LoadAsync(TokaDbContext db, CancellationToken ct)
    {
        var currency = await db.RestaurantSettings.Select(s => s.Currency).SingleAsync(ct);
        var rates = await db.VatCategories.ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);
        return new DishPricing(currency, rates);
    }

    public VatLine Price(Dish dish) => Price(dish.GrossPrice, dish.VatCategoryCode);

    public VatLine Price(decimal grossPrice, string vatCategoryCode) =>
        Vat.Split(new Money(grossPrice, currency), ratePercentByCategory[vatCategoryCode]);

    public MenuEndpoints.DishResponse ToResponse(Dish dish)
    {
        var price = Price(dish);
        return new MenuEndpoints.DishResponse(
            dish.Id,
            dish.SectionId,
            dish.Name,
            dish.Description,
            price.Gross,
            price.Net,
            dish.VatCategoryCode,
            dish.Allergens.ToCodes(),
            dish.Channels.ToCodes(),
            dish.SortOrder,
            dish.IsArchived,
            dish.TargetFoodCostPercent);
    }
}
