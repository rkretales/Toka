using Microsoft.AspNetCore.SignalR.Client;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Menu;

public sealed class SoldOutTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_sold_out_dish_leaves_the_online_menu_and_is_marked_on_the_dine_in_menu()
    {
        var dish = await new MenuBuilder(await api.CreateStaffClientAsync(StaffRole.Manager)).DishAsync("Salmon nigiri", "鮭握り", ["fish"]);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        (await kitchen.PutAsync($"/api/staff/kitchen/sold-out/{dish.Id}", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await OnlineDishIdsAsync()).ShouldNotContain(dish.Id);
        (await DineInDishAsync(dish.Id)).SoldOut.ShouldBeTrue();
    }

    [Fact]
    public async Task Sold_out_lasts_until_the_end_of_the_restaurant_day()
    {
        // Sign in after moving the clock: staff cookies expire on the same clock.
        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 21, 30, 0, TimeSpan.Zero)); // 22:30 in Amsterdam
        var dish = await new MenuBuilder(await api.CreateStaffClientAsync(StaffRole.Manager)).DishAsync("Sea bream nigiri", "鯛握り", ["fish"]);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);
        await kitchen.PutAsync($"/api/staff/kitchen/sold-out/{dish.Id}", null, Ct);

        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 22, 59, 0, TimeSpan.Zero)); // 23:59 local, same day
        (await OnlineDishIdsAsync()).ShouldNotContain(dish.Id);

        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 23, 1, 0, TimeSpan.Zero)); // 00:01 local, next day
        (await OnlineDishIdsAsync()).ShouldContain(dish.Id);
    }

    [Fact]
    public async Task The_kitchen_can_put_a_dish_back_on()
    {
        var dish = await new MenuBuilder(await api.CreateStaffClientAsync(StaffRole.Manager)).DishAsync("Hojicha", "ほうじ茶", []);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);
        await kitchen.PutAsync($"/api/staff/kitchen/sold-out/{dish.Id}", null, Ct);

        (await kitchen.DeleteAsync($"/api/staff/kitchen/sold-out/{dish.Id}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await OnlineDishIdsAsync()).ShouldContain(dish.Id);
        var board = await kitchen.GetFromJsonAsync<List<KitchenDish>>("/api/staff/kitchen/dishes", Ct);
        board!.Single(d => d.Id == dish.Id).SoldOut.ShouldBeFalse();
    }

    [Fact]
    public async Task Hosts_cannot_mark_dishes_sold_out()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        (await host.PutAsync($"/api/staff/kitchen/sold-out/{Guid.NewGuid()}", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Open_menu_pages_hear_about_sold_out_dishes_straight_away()
    {
        var dish = await new MenuBuilder(await api.CreateStaffClientAsync(StaffRole.Manager)).DishAsync("Edamame", "枝豆", ["soybeans"]);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);
        var received = new TaskCompletionSource<(Guid DishId, bool SoldOut)>();
        await using var hub = new HubConnectionBuilder()
            .WithUrl(new Uri(api.Server.BaseAddress, "/hubs/menu"), options => options.HttpMessageHandlerFactory = _ => api.Server.CreateHandler())
            .Build();
        hub.On<Guid, bool>("DishAvailabilityChanged", (dishId, soldOut) => received.TrySetResult((dishId, soldOut)));
        await hub.StartAsync(Ct);

        await kitchen.PutAsync($"/api/staff/kitchen/sold-out/{dish.Id}", null, Ct);

        (await received.Task.WaitAsync(TimeSpan.FromSeconds(10), Ct)).ShouldBe((dish.Id, true));
    }

    private async Task<List<Guid>> OnlineDishIdsAsync()
    {
        var menu = await api.CreateClient().GetFromJsonAsync<Menu>("/api/menu?channel=online", Ct);
        return [.. menu!.Sections.SelectMany(s => s.Dishes).Select(d => d.Id)];
    }

    private async Task<Dish> DineInDishAsync(Guid id)
    {
        var menu = await api.CreateClient().GetFromJsonAsync<Menu>("/api/menu?channel=dine-in", Ct);
        return menu!.Sections.SelectMany(s => s.Dishes).Single(d => d.Id == id);
    }

    private sealed record Dish(Guid Id, bool SoldOut);

    private sealed record Section(List<Dish> Dishes);

    private sealed record Menu(List<Section> Sections);

    private sealed record KitchenDish(Guid Id, TextBody Name, bool SoldOut);
}
