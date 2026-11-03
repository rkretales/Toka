using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Ordering;

public enum FulfilmentMethod
{
    Delivery,
    Takeaway,
}

public sealed record BasketItem(Guid DishId, int Quantity);

public sealed record BasketProblem(string Code, string Message, Guid? DishId = null);

/// <summary>A priced Basket: item lines, then the Delivery Fee line, and anything stopping it becoming an Order.</summary>
public sealed record PricedBasket(
    IReadOnlyList<SaleLine> Lines,
    decimal Subtotal,
    decimal DeliveryFee,
    decimal Total,
    decimal? MinimumOrder,
    double? DistanceKm,
    IReadOnlyList<BasketProblem> Problems,
    bool RequiresAgeCheck)
{
    public bool CanOrder => Problems.Count == 0;
}

/// <summary>
/// Prices a Basket on the server (R35): menu prices, VAT per line, the Delivery Zone's fee and
/// Minimum Order (R33), Sold Out and online-only checks (R5), and the age check for alcohol (R34).
/// </summary>
public sealed class BasketPricer(TokaDbContext db, SalesPricing pricing, IGeocoder geocoder, RestaurantClock clock, RestaurantSettingsReader settings)
{
    /// <summary>Prices a Basket for a fulfilment date (default today): Sold Out is a per-day mark (R5).</summary>
    public async Task<PricedBasket> PriceAsync(FulfilmentMethod method, string? postcode, IReadOnlyList<BasketItem> items, DateOnly? on, CancellationToken ct)
    {
        var problems = new List<BasketProblem>();
        var today = await clock.TodayAsync(ct);
        var dishIds = items.Select(i => i.DishId).Distinct().ToList();
        var dishes = await db.Dishes.AsNoTracking().Where(d => dishIds.Contains(d.Id) && !d.IsArchived).ToDictionaryAsync(d => d.Id, ct);

        foreach (var id in dishIds)
        {
            if (!dishes.TryGetValue(id, out var dish) || !dish.Channels.HasFlag(Channels.Online))
            {
                problems.Add(new("order.not_available_online", "This dish is not on the delivery and takeaway menu.", id));
            }
            else if (dish.SoldOutOn == (on ?? today))
            {
                problems.Add(new("order.sold_out", on is null || on == today ? $"{dish.Name.En} is sold out today." : $"{dish.Name.En} is sold out that day.", id));
            }
        }

        var orderable = items.Where(i => problems.All(p => p.DishId != i.DishId)).ToList();
        var priced = await pricing.PriceAsync([.. orderable.Select(i => new SaleItem(i.DishId, null, i.Quantity))], today, ct);
        var lines = priced.Lines.ToList();
        var subtotal = lines.Sum(l => l.Gross);
        var requiresAgeCheck = orderable.Any(i => dishes[i.DishId].VatCategoryCode == VatCategory.Alcohol);

        decimal fee = 0m;
        decimal? minimum = null;
        double? distance = null;
        if (method == FulfilmentMethod.Delivery)
        {
            var restaurant = await settings.GetAsync(ct);
            var point = string.IsNullOrWhiteSpace(postcode) ? null : await geocoder.LocateAsync(postcode.Trim(), ct);
            if (point is null)
            {
                problems.Add(new("order.unknown_postcode", "We could not find that postcode."));
            }
            else
            {
                distance = Math.Round(Geo.DistanceKm(new GeoPoint(restaurant.Latitude, restaurant.Longitude), point.Value), 2);
                var zone = DeliveryZones.Demo.For(distance.Value);
                if (zone is null)
                {
                    problems.Add(new("order.out_of_area", "We do not deliver that far. Takeaway is always possible."));
                }
                else
                {
                    minimum = zone.MinimumOrder;
                    if (subtotal < zone.MinimumOrder)
                    {
                        problems.Add(new("order.below_minimum", $"Delivery to this address starts at {zone.MinimumOrder:0.00}."));
                    }

                    fee = DeliveryZones.Demo.FeeFor(zone, subtotal);
                    if (fee > 0)
                    {
                        var rate = await db.VatCategories.Where(c => c.Code == VatCategory.DeliveryFee).Select(c => c.RatePercent).SingleAsync(ct);
                        lines.Add(SalesPricing.Line(lines.Count + 1, SaleLineKind.DeliveryFee, null, "Delivery", 1, fee, rate, unitCost: null, restaurant.Currency));
                    }
                }
            }
        }

        if (items.Count == 0)
        {
            problems.Add(new("order.empty", "The basket is empty."));
        }

        return new PricedBasket(lines, subtotal, fee, subtotal + fee, minimum, distance, problems, requiresAgeCheck);
    }
}
