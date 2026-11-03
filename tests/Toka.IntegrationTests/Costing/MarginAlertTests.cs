using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Costing;

public sealed class MarginAlertTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static readonly DateOnly LongAgo = new(2026, 1, 1);
    private static readonly DateOnly NextWeek = new(2026, 11, 10);

    [Fact]
    public async Task Dishes_above_their_target_food_cost_are_alerts_and_dishes_below_are_not()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var otoro = await IngredientAsync(client, "Otoro", 120m);
        var menu = new MenuBuilder(client);
        var expensive = await menu.DishAsync("Otoro sashimi", "大トロの造り", ["fish"], grossPrice: 30m);   // net 27.52, cost 12.00: 43.6%
        var fine = await menu.DishAsync("Otoro nigiri", "大トロ握り", ["fish"], grossPrice: 24m);           // net 22.02, cost 2.40: 10.9%
        await RecipeAsync(client, expensive.Id, otoro, 0.1m);
        await RecipeAsync(client, fine.Id, otoro, 0.02m);

        var alerts = await client.GetFromJsonAsync<List<AlertBody>>("/api/staff/costing/alerts", Ct);

        var alert = alerts!.ShouldHaveSingleItem();
        alert.Id.ShouldBe(expensive.Id);
        alert.FoodCostPercent.ShouldBe(43.6m);
        alert.TargetFoodCostPercent.ShouldBe(30m);
    }

    [Fact]
    public async Task Previewing_a_price_shows_which_dishes_it_would_push_over_target_without_saving_it()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var bream = await IngredientAsync(client, "Sea bream", 18m, yieldPercent: 45m);
        var menu = new MenuBuilder(client);
        var sashimi = await menu.DishAsync("Bream sashimi", "鯛の造り", ["fish"], grossPrice: 24m);  // net 22.02; 0.15 kg → 6.00: 27.2%
        var unrelated = await menu.DishAsync("Edamame", "枝豆", ["soybeans"], grossPrice: 6m);
        await RecipeAsync(client, sashimi.Id, bream, 0.15m);

        var response = await client.PostAsJsonAsync($"/api/staff/costing/ingredients/{bream}/prices/preview", new { pricePerUnit = 21.60m, effectiveFrom = NextWeek }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var preview = await response.Content.ReadFromJsonAsync<PreviewBody>(Ct);
        var row = preview!.Affected.ShouldHaveSingleItem();           // Edamame does not use sea bream
        row.Id.ShouldBe(sashimi.Id);
        row.FoodCostPercentBefore.ShouldBe(27.2m);
        row.FoodCostPercentAfter.ShouldBe(32.7m);                        // 7.20 ÷ 22.02
        row.CrossesTarget.ShouldBeTrue();
        preview.Affected.ShouldNotContain(a => a.Id == unrelated.Id);

        var history = await client.GetFromJsonAsync<List<PriceBody>>($"/api/staff/costing/ingredients/{bream}/prices", Ct);
        history!.ShouldHaveSingleItem().PricePerUnit.ShouldBe(18m);
    }

    [Fact]
    public async Task A_dish_can_carry_its_own_target_instead_of_the_restaurant_default()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var otoro = await IngredientAsync(client, "Otoro, premium", 120m);
        var dish = await new MenuBuilder(client).DishAsync("Otoro tasting", "大トロ三種", ["fish"], grossPrice: 30m); // 43.6%
        await RecipeAsync(client, dish.Id, otoro, 0.1m);

        var update = await client.PutAsJsonAsync($"/api/staff/menu/dishes/{dish.Id}", new
        {
            sectionId = dish.SectionId,
            name = dish.Name,
            grossPrice = 30m,
            vatCategory = "food",
            allergens = new[] { "fish" },
            channels = new[] { "dine-in" },
            targetFoodCostPercent = 45m,
        }, Ct);
        update.EnsureSuccessStatusCode();

        var alerts = await client.GetFromJsonAsync<List<AlertBody>>("/api/staff/costing/alerts", Ct);
        alerts!.ShouldNotContain(a => a.Id == dish.Id);
    }

    private static async Task<Guid> IngredientAsync(HttpClient client, string name, decimal price, decimal yieldPercent = 100m)
    {
        var response = await client.PostAsJsonAsync("/api/staff/costing/ingredients", new { name, unit = "kg", yieldPercent, pricePerUnit = price, effectiveFrom = LongAgo }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;
    }

    private static async Task RecipeAsync(HttpClient client, Guid dishId, Guid ingredientId, decimal quantity) =>
        (await client.PutAsJsonAsync($"/api/staff/costing/recipes/{dishId}", new { lines = new[] { new { ingredientId, quantity } } }, Ct)).EnsureSuccessStatusCode();

    private sealed record IdBody(Guid Id);

    private sealed record PriceBody(DateOnly EffectiveFrom, decimal PricePerUnit);

    private sealed record AlertBody(string Kind, Guid Id, TextBody Name, decimal FoodCostPercent, decimal TargetFoodCostPercent);

    private sealed record AffectedBody(string Kind, Guid Id, TextBody Name, decimal? FoodCostPercentBefore, decimal? FoodCostPercentAfter, decimal TargetFoodCostPercent, bool CrossesTarget);

    private sealed record PreviewBody(List<AffectedBody> Affected);
}
