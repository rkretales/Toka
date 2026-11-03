using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Ordering;

public sealed class BasketTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_takeaway_basket_is_priced_from_the_online_menu_with_no_fee()
    {
        var bento = await DishAsync("Basket bento", 26m);

        var basket = await QuoteAsync(new { method = "takeaway", items = new[] { new { dishId = bento, quantity = 2 } } });

        basket.Subtotal.Amount.ShouldBe(52m);
        basket.DeliveryFee.Amount.ShouldBe(0m);
        basket.Total.Amount.ShouldBe(52m);
        basket.Problems.ShouldBeEmpty();
    }

    [Fact]
    public async Task Delivery_adds_the_fee_for_the_distance_band_of_the_postcode()
    {
        var bento = await DishAsync("Near bento", 20m);

        var basket = await QuoteAsync(new { method = "delivery", postcode = "1002", items = new[] { new { dishId = bento, quantity = 2 } } });

        basket.DistanceKm!.Value.ShouldBe(1.5, tolerance: 0.05);
        basket.DeliveryFee.Amount.ShouldBe(4.50m);
        basket.Total.Amount.ShouldBe(44.50m);
        basket.MinimumOrder!.Amount.ShouldBe(35m);
    }

    [Theory]
    [InlineData("1005", 2, "order.below_minimum")]  // 4.5 km needs €50; two at €20 is €40
    [InlineData("1010", 5, "order.out_of_area")]    // 10.5 km
    [InlineData("9999", 5, "order.unknown_postcode")]
    public async Task Problems_with_delivery_are_explained_on_the_basket(string postcode, int quantity, string code)
    {
        var bento = await DishAsync($"Far bento {postcode}", 20m);

        var basket = await QuoteAsync(new { method = "delivery", postcode, items = new[] { new { dishId = bento, quantity } } });

        basket.Problems.Select(p => p.Code).ShouldBe([code]);
    }

    [Fact]
    public async Task Dishes_not_sold_online_or_sold_out_today_cannot_be_ordered()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(manager);
        var dineInOnly = await menu.DishAsync("Counter only", "カウンター", [], grossPrice: 30m, channels: ["dine-in"]);
        var soldOut = await menu.DishAsync("Gone today", "終了", [], grossPrice: 12m, channels: ["online"]);
        await (await api.CreateStaffClientAsync(StaffRole.Kitchen)).PutAsync($"/api/staff/kitchen/sold-out/{soldOut.Id}", null, Ct);

        var basket = await QuoteAsync(new { method = "takeaway", items = new[] { new { dishId = dineInOnly.Id, quantity = 1 }, new { dishId = soldOut.Id, quantity = 1 } } });

        basket.Problems.Select(p => (p.Code, p.DishId)).ShouldBe([("order.not_available_online", dineInOnly.Id), ("order.sold_out", soldOut.Id)], ignoreOrder: true);
    }

    [Fact]
    public async Task A_basket_with_alcohol_needs_an_age_check()
    {
        var sake = await DishAsync("Basket sake bottle", 98m, "alcohol");

        var basket = await QuoteAsync(new { method = "takeaway", items = new[] { new { dishId = sake, quantity = 1 } } });

        basket.RequiresAgeCheck.ShouldBeTrue();
    }

    private async Task<Guid> DishAsync(string name, decimal price, string vat = "food")
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        return (await new MenuBuilder(manager).DishAsync(name, "料理", [], grossPrice: price, vatCategory: vat, channels: ["online"])).Id;
    }

    private async Task<BasketBody> QuoteAsync(object request)
    {
        var response = await api.CreateApiClient().PostAsJsonAsync("/api/baskets/quote", request, Ct);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<BasketBody>(Ct))!;
    }

    private sealed record ProblemItem(string Code, string Message, Guid? DishId);

    private sealed record BasketBody(MoneyBody Subtotal, MoneyBody DeliveryFee, MoneyBody Total, MoneyBody? MinimumOrder, double? DistanceKm, List<ProblemItem> Problems, bool RequiresAgeCheck);
}
