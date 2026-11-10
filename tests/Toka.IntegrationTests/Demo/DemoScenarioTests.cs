using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Menu;
using Toka.Api.Platform.Data;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Demo;

public sealed class DemoScenarioTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_guide_lists_a_live_service_today_and_every_status_with_working_guest_links()
    {
        var demo = await ScenarioApiAsync();
        var manager = await demo.CreateStaffClientAsync(StaffRole.Manager);

        var guide = (await manager.GetFromJsonAsync<List<ScenarioBody>>("/api/staff/demo/scenarios", Ct))!;

        // Tuesday 3 November: today's service, the guest-link bookings, an order and an event in each status.
        guide.Count(s => s.Group == "Today's service").ShouldBe(11);
        guide.Where(s => s.Group == "Orders").Select(s => s.Title.Split(':')[0])
            .ShouldBe(["Placed", "Accepted", "Preparing", "Ready", "Out for delivery", "Completed", "Rejected", "Awaiting payment"]);
        guide.Where(s => s.Group == "Catering").Select(s => s.Title.Split(':')[0])
            .ShouldBe(["Enquiry", "Quoted", "Confirmed", "Balance paid", "Delivered", "Completed", "Cancelled", "Expired"]);

        var guest = demo.CreateClient();
        foreach (var scenario in guide.Where(s => !s.Path.StartsWith("/staff/", StringComparison.Ordinal)))
        {
            var response = await guest.GetAsync(ApiPathFor(scenario.Path), Ct);
            response.StatusCode.ShouldBe(HttpStatusCode.OK, $"{scenario.Reference} {scenario.Path}");
        }

        var floor = await manager.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-03", Ct);
        floor!.Bookings.Count(b => b.Reference.StartsWith("TK-TEST", StringComparison.Ordinal)).ShouldBe(11); // the no-show stays on the floor
    }

    [Fact]
    public async Task A_reset_puts_scenarios_back_as_they_started()
    {
        var demo = await ScenarioApiAsync();
        var host = await demo.CreateStaffClientAsync(StaffRole.Manager);
        var guide = (await host.GetFromJsonAsync<List<ScenarioBody>>("/api/staff/demo/scenarios", Ct))!;
        var confirmed = guide.First(s => s.Group == "Today's service" && s.Title.StartsWith("Confirmed", StringComparison.Ordinal));
        var floor = (await host.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-03", Ct))!;
        var booking = floor.Bookings.Single(b => b.Reference == confirmed.Reference);

        (await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/status", new { status = "arrived" }, Ct)).EnsureSuccessStatusCode();
        (await host.GetFromJsonAsync<List<ScenarioBody>>("/api/staff/demo/scenarios", Ct))!
            .Single(s => s.Reference == confirmed.Reference).Title.ShouldStartWith("Arrived");

        var reset = await host.PostAsync("/api/staff/demo/scenarios/reset", null, Ct);

        reset.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await reset.Content.ReadFromJsonAsync<List<ScenarioBody>>(Ct))!
            .Single(s => s.Reference == confirmed.Reference).Title.ShouldStartWith("Confirmed");
    }

    [Fact]
    public async Task Paid_scenarios_have_payments_behind_them_so_refunds_work()
    {
        var demo = await ScenarioApiAsync();
        var manager = await demo.CreateStaffClientAsync(StaffRole.Manager);
        var guide = (await manager.PostAsync("/api/staff/demo/scenarios/reset", null, Ct)).Content;
        var scenarios = (await guide.ReadFromJsonAsync<List<ScenarioBody>>(Ct))!;

        // The counter booking's deposit comes back when the guest cancels well before the lock.
        var counter = scenarios.Single(s => s.Group == "Bookings" && s.Title.StartsWith("Confirmed: counter", StringComparison.Ordinal));
        var cancelled = await demo.CreateApiClient().DeleteAsync(ApiPathFor(counter.Path), Ct);
        cancelled.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await cancelled.Content.ReadFromJsonAsync<CancelBody>(Ct))!.Refunded.Amount.ShouldBe(100m);

        // A placed order rejected by the kitchen is refunded in full.
        var placed = scenarios.Single(s => s.Group == "Orders" && s.Title.StartsWith("Placed", StringComparison.Ordinal));
        var orders = (await manager.GetFromJsonAsync<List<KitchenOrderBody>>("/api/staff/kitchen/orders?date=2026-11-03", Ct))!;
        var order = orders.Single(o => o.Reference == placed.Reference);
        (await manager.PostAsJsonAsync($"/api/staff/orders/{order.Id}/status", new { status = "rejected" }, Ct)).EnsureSuccessStatusCode();
        await using var scope = demo.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
        var payment = await db.Payments.SingleAsync(p => p.SubjectId == order.Id, Ct);
        payment.RefundedAmount.ShouldBe(payment.Amount);
    }

    [Fact]
    public async Task An_unpaid_order_is_held_no_later_than_its_own_slot()
    {
        var demo = await ScenarioApiAsync();
        var manager = await demo.CreateStaffClientAsync(StaffRole.Manager);
        var scenarios = (await (await manager.PostAsync("/api/staff/demo/scenarios/reset", null, Ct)).Content.ReadFromJsonAsync<List<ScenarioBody>>(Ct))!;
        var awaiting = scenarios.Single(s => s.Group == "Orders" && s.Title.StartsWith("Awaiting payment", StringComparison.Ordinal));

        await using var scope = demo.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
        var order = await db.Orders.SingleAsync(o => o.Reference == awaiting.Reference, Ct);

        order.PaymentDueBy.ShouldNotBeNull();
        order.PaymentDueBy.Value.ShouldBeLessThanOrEqualTo(order.SlotStartsAt);
    }

    [Fact]
    public async Task Two_resets_at_once_both_succeed()
    {
        var demo = await ScenarioApiAsync();
        var manager = await demo.CreateStaffClientAsync(StaffRole.Manager);

        var resets = await Task.WhenAll(
            manager.PostAsync("/api/staff/demo/scenarios/reset", null, Ct),
            manager.PostAsync("/api/staff/demo/scenarios/reset", null, Ct));

        resets.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
    }

    [Fact]
    public async Task Without_the_scenarios_switch_there_is_no_guide()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);

        (await manager.GetAsync("/api/staff/demo/scenarios", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private async Task<WebApplicationFactory<Program>> ScenarioApiAsync()
    {
        await using (var scope = api.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            if (!await db.Dishes.AnyAsync(Ct))
            {
                await DemoMenuSeeder.SeedAsync(db, Ct);
                await DemoCateringSeeder.SeedAsync(db, Ct);
            }
        }

        return api.WithSettings(("Demo:Scenarios", "true"));
    }

    private static string ApiPathFor(string path) => path.Split('/', StringSplitOptions.RemoveEmptyEntries) switch
    {
        ["booking", var token] => $"/api/bookings/manage/{token}",
        ["order", var token] => $"/api/orders/track/{token}",
        ["catering", "quote", var token] => $"/api/catering/quotes/{token}",
        ["pay", var id] => $"/api/payments/{id}",
        _ => throw new InvalidOperationException($"No guest page for {path}"),
    };

    private sealed record ScenarioBody(string Group, string Title, string Detail, string Reference, string Path);

    private sealed record FloorBody(List<FloorBookingBody> Bookings);

    private sealed record MoneyAmount(decimal Amount);

    private sealed record CancelBody(string Status, MoneyAmount Refunded);

    private sealed record KitchenOrderBody(Guid Id, string Reference);

    private sealed record FloorBookingBody(Guid Id, string Reference);
}
