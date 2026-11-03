using System.ComponentModel.DataAnnotations;
using Toka.Api.Common;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Ordering;

public static class BasketEndpoints
{
    public sealed record ItemRequest(Guid DishId, [property: Range(1, 50)] int Quantity);

    public sealed record QuoteRequest(FulfilmentMethod Method, [property: StringLength(12)] string? Postcode, [property: Required] ItemRequest[] Items, DateOnly? Date = null);

    public sealed record BasketLine(Guid? DishId, string Kind, string Name, int Quantity, Money UnitPrice, Money Gross);

    public sealed record BasketResponse(
        IReadOnlyList<BasketLine> Lines,
        Money Subtotal,
        Money DeliveryFee,
        Money Total,
        Money? MinimumOrder,
        double? DistanceKm,
        IReadOnlyList<BasketProblem> Problems,
        bool RequiresAgeCheck);

    public static IEndpointRouteBuilder MapBasketEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapPost("/api/baskets/quote", QuoteAsync).WithTags("Ordering").AllowAnonymous();
        return routes;
    }

    private static async Task<IResult> QuoteAsync(QuoteRequest request, BasketPricer pricer, RestaurantSettingsReader settings, CancellationToken ct)
    {
        if (request.Items.Length > 40)
        {
            return Problems.Validation("items", "A basket holds at most 40 different dishes.");
        }

        var basket = await pricer.PriceAsync(request.Method, request.Postcode, [.. request.Items.Select(i => new BasketItem(i.DishId, i.Quantity))], request.Date, ct);
        return TypedResults.Ok(ToResponse(basket, await settings.CurrencyAsync(ct)));
    }

    public static BasketResponse ToResponse(PricedBasket basket, string currency)
    {
        Money M(decimal amount) => new(amount, currency);
        return new BasketResponse(
            [.. basket.Lines.Select(l => new BasketLine(l.ItemId, l.Kind.ToString(), l.Name, l.Quantity, M(l.UnitGross), M(l.Gross)))],
            M(basket.Subtotal), M(basket.DeliveryFee), M(basket.Total), basket.MinimumOrder is { } min ? M(min) : null,
            basket.DistanceKm, basket.Problems, basket.RequiresAgeCheck);
    }
}
