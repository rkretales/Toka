using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Floor;

public sealed class BillTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Closing_a_bill_prices_each_line_with_its_vat_and_completes_the_visit()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(manager);
        var sashimi = await menu.DishAsync("Bill sashimi", "造り", ["fish"], grossPrice: 24m);
        var sake = await menu.DishAsync("Bill sake", "酒", [], grossPrice: 16m, vatCategory: "alcohol");
        var booking = await SeatedBookingAsync("2026-11-24", "19:00", 2);

        var response = await manager.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new
        {
            lines = new object[] { new { dishId = sashimi.Id, quantity = 2 }, new { dishId = sake.Id, quantity = 3 } },
            paymentMethod = "card",
        }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var bill = await response.Content.ReadFromJsonAsync<BillBody>(Ct);
        bill!.Gross.Amount.ShouldBe(96m);                    // 2 × 24 + 3 × 16
        bill.Vat.Single(v => v.RatePercent == 9m).Vat.Amount.ShouldBe(3.96m);   // 48.00 → net 44.04
        bill.Vat.Single(v => v.RatePercent == 21m).Vat.Amount.ShouldBe(8.33m);  // 48.00 → net 39.67
        bill.Net.Amount.ShouldBe(83.71m);
        bill.Covers.ShouldBe(2);

        var sheet = await manager.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-24", Ct);
        sheet!.Bookings.Single(b => b.Id == booking.Id).Status.ShouldBe("completed");
    }

    [Fact]
    public async Task Each_line_keeps_its_cost_at_the_time_of_sale_even_after_prices_rise()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var tuna = await IngredientAsync(manager, "Bill tuna", 60m);
        var dish = await new MenuBuilder(manager).DishAsync("Bill tuna sashimi", "鮪", ["fish"], grossPrice: 34m);
        (await manager.PutAsJsonAsync($"/api/staff/costing/recipes/{dish.Id}", new { lines = new[] { new { ingredientId = tuna, quantity = 0.1m } } }, Ct)).EnsureSuccessStatusCode();
        var booking = await SeatedBookingAsync("2026-11-25", "19:00", 2);
        var bill = await (await manager.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new { lines = new[] { new { dishId = dish.Id, quantity = 2 } }, paymentMethod = "card" }, Ct))
            .Content.ReadFromJsonAsync<BillBody>(Ct);
        bill!.Lines.Single().CostSnapshot.ShouldBe(12m); // 2 × 0.1 kg × 60

        await manager.PostAsJsonAsync($"/api/staff/costing/ingredients/{tuna}/prices", new { pricePerUnit = 90m, effectiveFrom = "2026-11-03" }, Ct);

        var again = await manager.GetFromJsonAsync<BillBody>($"/api/staff/bookings/{booking.Id}/bill", Ct);
        again!.Lines.Single().CostSnapshot.ShouldBe(12m);
    }

    [Fact]
    public async Task A_tatami_bill_below_the_minimum_spend_is_topped_up_with_a_shortfall_line()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(manager).DishAsync("Bill kaiseki", "懐石", [], grossPrice: 109m); // net 100.00
        var booking = await SeatedBookingAsync("2026-11-26", "19:00", 4, "tatami-room");

        var bill = await (await manager.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new { lines = new[] { new { dishId = dish.Id, quantity = 4 } }, paymentMethod = "card" }, Ct))
            .Content.ReadFromJsonAsync<BillBody>(Ct);

        var shortfall = bill!.Lines.Single(l => l.Kind == "minimum-spend");
        shortfall.Net.Amount.ShouldBe(200m);    // 600 − 4 × 100
        bill.Net.Amount.ShouldBe(600m);
    }

    [Fact]
    public async Task Hosts_close_bills_but_never_see_their_cost()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(manager).DishAsync("Bill tea", "茶", [], grossPrice: 6m, vatCategory: "soft-drink");
        var booking = await SeatedBookingAsync("2026-11-27", "19:00", 2);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var bill = await (await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new { lines = new[] { new { dishId = dish.Id, quantity = 2 } }, paymentMethod = "cash" }, Ct))
            .Content.ReadFromJsonAsync<BillBody>(Ct);

        bill!.Gross.Amount.ShouldBe(12m);
        bill.Lines.ShouldAllBe(l => l.CostSnapshot == null);
    }

    [Fact]
    public async Task Only_a_seated_party_can_have_its_bill_closed()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(manager).DishAsync("Bill water", "水", [], grossPrice: 5m);
        var booking = await api.CreateApiClient().BookOkAsync("dining-room", "2026-11-28", "19:00", 2);

        var response = await manager.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new { lines = new[] { new { dishId = dish.Id, quantity = 1 } }, paymentMethod = "card" }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    private async Task<BookingResponse> SeatedBookingAsync(string date, string time, int partySize, string area = "dining-room")
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        var booking = await host.BookOkAsync(area, date, time, partySize, email: $"{Guid.NewGuid():N}@example.com");
        if (booking.PaymentId is { } paymentId)
        {
            (await host.PostAsJsonAsync($"/api/payments/{paymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();
        }

        (await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/status", new { status = "seated" }, Ct)).EnsureSuccessStatusCode();
        return booking;
    }

    private static async Task<Guid> IngredientAsync(HttpClient client, string name, decimal price)
    {
        var response = await client.PostAsJsonAsync("/api/staff/costing/ingredients", new { name, unit = "kg", yieldPercent = 100m, pricePerUnit = price, effectiveFrom = "2026-01-01" }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;
    }

    private sealed record IdBody(Guid Id);

    private sealed record LineBody(string Kind, string Name, int Quantity, MoneyBody Gross, MoneyBody Net, MoneyBody Vat, decimal VatRatePercent, decimal? CostSnapshot);

    private sealed record VatRateBody(decimal RatePercent, MoneyBody Net, MoneyBody Vat, MoneyBody Gross);

    private sealed record BillBody(Guid Id, int Covers, List<LineBody> Lines, List<VatRateBody> Vat, MoneyBody Net, MoneyBody Gross);

    private sealed record FloorBooking(Guid Id, string Status);

    private sealed record FloorBody(List<FloorBooking> Bookings);
}
