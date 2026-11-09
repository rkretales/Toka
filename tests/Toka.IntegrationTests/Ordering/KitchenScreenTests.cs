using Microsoft.AspNetCore.SignalR.Client;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Ordering;

public sealed class KitchenScreenTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_kitchen_sees_paid_orders_and_takes_a_takeaway_through_to_collection()
    {
        var order = await PlacedOrderAsync("takeaway");
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        var board = await kitchen.GetFromJsonAsync<List<KitchenOrder>>("/api/staff/kitchen/orders?date=2026-11-04", Ct);
        var ticket = board!.Single(o => o.Id == order.Id);
        ticket.Lines.ShouldHaveSingleItem().Quantity.ShouldBe(2);
        ticket.Status.ShouldBe("placed");

        foreach (var status in new[] { "accepted", "preparing", "ready", "completed" })
        {
            (await SetAsync(kitchen, order.Id, status)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        }

        (await TrackAsync(order.TrackingToken)).Status.ShouldBe("completed");
    }

    [Fact]
    public async Task A_delivery_must_go_out_before_it_is_completed()
    {
        var order = await PlacedOrderAsync("delivery");
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);
        foreach (var status in new[] { "accepted", "preparing", "ready" })
        {
            await SetAsync(kitchen, order.Id, status);
        }

        var skip = await SetAsync(kitchen, order.Id, "completed");

        skip.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await SetAsync(kitchen, order.Id, "out-for-delivery")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Rejecting_an_order_refunds_the_guest()
    {
        var order = await PlacedOrderAsync("takeaway");
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        (await SetAsync(kitchen, order.Id, "rejected")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await TrackAsync(order.TrackingToken)).Status.ShouldBe("rejected");
        var payment = await api.CreateClient().GetFromJsonAsync<PaymentBody>($"/api/payments/{order.PaymentId}", Ct);
        payment!.Refunded.Amount.ShouldBe(52m);
    }

    [Fact]
    public async Task The_guest_tracking_page_hears_each_change_live()
    {
        var order = await PlacedOrderAsync("takeaway");
        var heard = new List<string>();
        var ready = new TaskCompletionSource();
        await using var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(api.Server.BaseAddress, "/hubs/orders"), o => o.HttpMessageHandlerFactory = _ => api.Server.CreateHandler())
            .Build();
        hub.On<string>("OrderStatus", status =>
        {
            heard.Add(status);
            if (status == "Ready" || status == "ready")
            {
                ready.TrySetResult();
            }
        });
        await hub.StartAsync(Ct);
        await hub.InvokeAsync("Track", order.TrackingToken, Ct);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        foreach (var status in new[] { "accepted", "preparing", "ready" })
        {
            await SetAsync(kitchen, order.Id, status);
        }

        await ready.Task.WaitAsync(TimeSpan.FromSeconds(10), Ct);
        heard.Select(h => h.ToLowerInvariant()).ShouldBe(["accepted", "preparing", "ready"]);
    }

    [Fact]
    public async Task Tracking_says_how_the_order_comes_and_where_with_each_dish_named_in_both_languages()
    {
        var order = await PlacedOrderAsync("delivery");

        var tracked = await api.CreateClient().GetFromJsonAsync<TrackedBody>($"/api/orders/track/{order.TrackingToken}", Ct);

        tracked!.Method.ShouldBe("delivery");
        tracked.Address.ShouldBe("Lantern Lane 3, 1002");
        var dish = tracked.Lines.Single(l => l.Kind == "dish");
        dish.Names!.Ja.ShouldBe("弁当");
        dish.Names.En.ShouldStartWith("Kitchen bento");
        tracked.Lines.Single(l => l.Kind == "delivery-fee").Names.ShouldBeNull();
    }

    [Fact]
    public async Task Hosts_do_not_run_the_kitchen()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        (await host.GetAsync("/api/staff/kitchen/orders?date=2026-11-04", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private async Task<PlacedOrder> PlacedOrderAsync(string method)
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(manager).DishAsync($"Kitchen bento {Guid.NewGuid():N}", "弁当", [], grossPrice: 26m, channels: ["online"]);
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/orders")
        {
            Content = JsonContent.Create(new
            {
                method,
                date = "2026-11-04",
                slot = "19:30",
                items = new[] { new { dishId = dish.Id, quantity = 2 } },
                expectedTotal = method == "delivery" ? 52m + 4.50m : 52m,
                guest = new { name = "Kai Mori", email = "kai@example.com", phone = "+00 600" },
                street = "Lantern Lane 3",
                postcode = "1002",
                ageConfirmed = false,
                notes = "",
            }),
            Headers = { { "Idempotency-Key", Guid.NewGuid().ToString() } },
        };
        var response = await api.CreateApiClient().SendAsync(request, Ct);
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var order = (await response.Content.ReadFromJsonAsync<PlacedOrder>(Ct))!;
        (await api.CreateApiClient().PostAsJsonAsync($"/api/payments/{order.PaymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();
        return order;
    }

    private static Task<HttpResponseMessage> SetAsync(HttpClient kitchen, Guid orderId, string status) =>
        kitchen.PostAsJsonAsync($"/api/staff/orders/{orderId}/status", new { status }, Ct);

    private async Task<TrackBody> TrackAsync(string token) => (await api.CreateClient().GetFromJsonAsync<TrackBody>($"/api/orders/track/{token}", Ct))!;

    private sealed record PlacedOrder(Guid Id, Guid PaymentId, string TrackingToken);

    private sealed record KitchenLine(string Name, int Quantity);

    private sealed record KitchenOrder(Guid Id, string Reference, string Status, string Method, string SlotTime, List<KitchenLine> Lines);

    private sealed record TrackBody(string Status);

    private sealed record NamesBody(string En, string Ja);

    private sealed record TrackedLineBody(string Kind, string Name, NamesBody? Names, int Quantity);

    private sealed record TrackedBody(string Method, string? Address, List<TrackedLineBody> Lines);

    private sealed record PaymentBody(MoneyBody Refunded);
}
