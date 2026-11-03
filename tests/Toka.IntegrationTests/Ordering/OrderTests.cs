using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Ordering;

public sealed class OrderTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_paid_order_is_placed_and_can_be_tracked()
    {
        var bento = await DishAsync("Order bento", 26m);
        var response = await SubmitAsync(Guid.NewGuid().ToString(), Order(bento, 2, expectedTotal: 52m));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var order = await response.Content.ReadFromJsonAsync<OrderBody>(Ct);
        order!.Status.ShouldBe("pending-payment");
        order.Total.Amount.ShouldBe(52m);
        order.Reference.ShouldMatch("^TO-[A-Z2-9]{6}$");

        (await api.CreateApiClient().PostAsJsonAsync($"/api/payments/{order.PaymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();

        var tracked = await api.CreateClient().GetFromJsonAsync<TrackBody>($"/api/orders/track/{order.TrackingToken}", Ct);
        tracked!.Status.ShouldBe("placed");
        tracked.SlotTime.ShouldBe("18:30");
    }

    [Fact]
    public async Task Sending_the_same_order_twice_with_one_key_creates_one_order()
    {
        var bento = await DishAsync("Twice bento", 20m);
        var key = Guid.NewGuid().ToString();
        var body = Order(bento, 2, expectedTotal: 40m);

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => SubmitAsync(key, body)));

        responses.ShouldAllBe(r => r.IsSuccessStatusCode);
        var orders = await Task.WhenAll(responses.Select(async r => (await r.Content.ReadFromJsonAsync<OrderBody>(Ct))!));
        orders.Select(o => o.Id).Distinct().ShouldHaveSingleItem();
        orders.ShouldAllBe(o => !string.IsNullOrEmpty(o.TrackingToken)); // a retry can still reach the pay and tracking pages
        orders.Select(o => o.TrackingToken).Distinct().ShouldHaveSingleItem();
    }

    [Fact]
    public async Task A_dish_sold_out_today_can_still_be_ordered_for_tomorrow()
    {
        var bento = await DishAsync("Tomorrow bento", 20m);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);
        (await kitchen.PutAsync($"/api/staff/kitchen/sold-out/{bento}", null, Ct)).EnsureSuccessStatusCode();

        var response = await SubmitAsync(Guid.NewGuid().ToString(), Order(bento, 1, expectedTotal: 20m));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Fact]
    public async Task No_orders_are_taken_on_a_closed_day()
    {
        var bento = await DishAsync("Closed bento", 20m);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        (await manager.PostAsJsonAsync("/api/staff/closures", new { date = "2026-11-06", service = (string?)null, reason = "Staff day" }, Ct)).EnsureSuccessStatusCode();

        var response = await SubmitAsync(Guid.NewGuid().ToString(), Order(bento, 1, expectedTotal: 20m, date: "2026-11-06"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("order.no_such_slot");
        (await api.CreateClient().GetFromJsonAsync<List<SlotBody>>("/api/fulfilment-slots?date=2026-11-06&method=takeaway", Ct))!.ShouldBeEmpty();
    }

    [Fact]
    public async Task Reusing_a_key_for_a_different_order_is_refused()
    {
        var bento = await DishAsync("Reuse bento", 20m);
        var key = Guid.NewGuid().ToString();
        (await SubmitAsync(key, Order(bento, 2, expectedTotal: 40m))).EnsureSuccessStatusCode();

        var second = await SubmitAsync(key, Order(bento, 3, expectedTotal: 60m));

        second.StatusCode.ShouldBe(HttpStatusCode.UnprocessableEntity);
        (await second.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("order.idempotency_key_reused");
    }

    [Fact]
    public async Task An_order_needs_an_idempotency_key()
    {
        var bento = await DishAsync("Keyless bento", 20m);

        var response = await api.CreateApiClient().PostAsJsonAsync("/api/orders", Order(bento, 1, expectedTotal: 20m), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("order.idempotency_key_required");
    }

    [Fact]
    public async Task A_basket_priced_before_a_price_change_is_refused_with_the_changes()
    {
        var bento = await DishAsync("Changing bento", 20m);

        var response = await SubmitAsync(Guid.NewGuid().ToString(), Order(bento, 2, expectedTotal: 36m)); // the guest saw 18.00 each

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var problem = await response.Content.ReadFromJsonAsync<StaleBody>(Ct);
        problem!.Code.ShouldBe("order.basket_changed");
        problem.Basket.Total.Amount.ShouldBe(40m);
    }

    [Fact]
    public async Task A_slot_takes_at_most_ten_orders_even_when_they_arrive_together()
    {
        var bento = await DishAsync("Rush bento", 20m);

        var responses = await Task.WhenAll(Enumerable.Range(0, 12).Select(_ =>
            SubmitAsync(Guid.NewGuid().ToString(), Order(bento, 1, expectedTotal: 20m, slot: "19:00"))));

        responses.Count(r => r.StatusCode == HttpStatusCode.Created).ShouldBe(10);
        var refused = responses.Where(r => r.StatusCode != HttpStatusCode.Created).ToList();
        refused.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Conflict);
        (await refused[0].Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("order.slot_full");
        var slots = await api.CreateClient().GetFromJsonAsync<List<SlotBody>>("/api/fulfilment-slots?date=2026-11-04&method=takeaway", Ct);
        slots!.Single(s => s.Time == "19:00").Available.ShouldBeFalse();
    }

    [Fact]
    public async Task Alcohol_needs_the_over_18_confirmation()
    {
        var sake = await DishAsync("Order sake", 98m, "alcohol");
        var body = System.Text.Json.JsonSerializer.SerializeToNode(Order(sake, 1, expectedTotal: 98m))!;
        body["ageConfirmed"] = false;

        var response = await api.CreateApiClient().SendAsync(new HttpRequestMessage(HttpMethod.Post, "/api/orders")
        {
            Content = JsonContent.Create(body),
            Headers = { { "Idempotency-Key", Guid.NewGuid().ToString() } },
        }, Ct);

        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("order.age_check_required");
    }

    private async Task<Guid> DishAsync(string name, decimal price, string vat = "food")
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        return (await new MenuBuilder(manager).DishAsync(name, "料理", [], grossPrice: price, vatCategory: vat, channels: ["online"])).Id;
    }

    private static object Order(Guid dishId, int quantity, decimal expectedTotal, string slot = "18:30", string date = "2026-11-04") => new
    {
        method = "takeaway",
        date,
        slot,
        items = new[] { new { dishId, quantity } },
        expectedTotal,
        guest = new { name = "Kai Mori", email = "kai@example.com", phone = "+00 600" },
        ageConfirmed = true,
        notes = "",
    };

    private Task<HttpResponseMessage> SubmitAsync(string key, object body) =>
        api.CreateApiClient().SendAsync(new HttpRequestMessage(HttpMethod.Post, "/api/orders")
        {
            Content = JsonContent.Create(body),
            Headers = { { "Idempotency-Key", key } },
        }, Ct);

    private sealed record OrderBody(Guid Id, string Reference, string Status, MoneyBody Total, Guid? PaymentId, string TrackingToken);

    private sealed record TrackBody(string Reference, string Status, string SlotTime);

    private sealed record BasketTotals(MoneyBody Total);

    private sealed record StaleBody(string Code, BasketTotals Basket);

    private sealed record SlotBody(string Time, bool Available, int OrdersLeft);
}
