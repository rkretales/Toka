using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Costing;

public sealed class RecipeTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static readonly DateOnly LongAgo = new(2026, 1, 1);
    private static readonly DateOnly PriceRise = new(2026, 9, 1);

    [Fact]
    public async Task A_dish_costs_its_recipe_including_prep_recipes_and_shows_its_food_cost_against_target()
    {
        var (client, tuna, sushiRice) = await KitchenBasicsAsync();
        var nigiri = await new MenuBuilder(client).DishAsync("Tuna nigiri", "鮪握り", ["fish"], grossPrice: 16m);

        (await client.PutAsJsonAsync($"/api/staff/costing/recipes/{nigiri.Id}", new
        {
            lines = new object[] { new { ingredientId = tuna, quantity = 0.04m }, new { prepRecipeId = sushiRice, quantity = 0.05m } },
        }, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var costs = await client.GetFromJsonAsync<CostReport>("/api/staff/costing/dish-costs?on=2026-06-01", Ct);
        var row = costs!.Dishes.Single(d => d.DishId == nigiri.Id);
        row.Cost.ShouldBe(3.21m);            // 0.04 kg × 60 ÷ 80% + 0.05 kg sushi rice × 4.20
        row.NetPrice.ShouldBe(14.68m);       // 16.00 ÷ 1.09
        row.FoodCostPercent.ShouldBe(21.9m);
        row.TargetFoodCostPercent.ShouldBe(30m);
        row.OverTarget.ShouldBeFalse();
        row.HasRecipe.ShouldBeTrue();
    }

    [Fact]
    public async Task Costs_on_a_past_date_use_the_prices_in_effect_then()
    {
        var (client, tuna, _) = await KitchenBasicsAsync();
        var sashimi = await new MenuBuilder(client).DishAsync("Tuna sashimi", "鮪の造り", ["fish"], grossPrice: 34m);
        await client.PutAsJsonAsync($"/api/staff/costing/recipes/{sashimi.Id}", new { lines = new[] { new { ingredientId = tuna, quantity = 0.1m } } }, Ct);
        await client.PostAsJsonAsync($"/api/staff/costing/ingredients/{tuna}/prices", new { pricePerUnit = 80m, effectiveFrom = PriceRise }, Ct);

        var before = await client.GetFromJsonAsync<CostReport>("/api/staff/costing/dish-costs?on=2026-08-31", Ct);
        var after = await client.GetFromJsonAsync<CostReport>("/api/staff/costing/dish-costs?on=2026-09-01", Ct);

        before!.Dishes.Single(d => d.DishId == sashimi.Id).Cost.ShouldBe(7.50m);
        after!.Dishes.Single(d => d.DishId == sashimi.Id).Cost.ShouldBe(10.00m);
    }

    [Fact]
    public async Task A_set_menu_costs_the_sum_of_its_courses()
    {
        var (client, tuna, sushiRice) = await KitchenBasicsAsync();
        var menu = new MenuBuilder(client);
        var sashimi = await menu.DishAsync("Tuna tataki", "鮪のたたき", ["fish"], grossPrice: 30m);
        var rice = await menu.DishAsync("Sushi rice bowl", "酢飯", [], grossPrice: 6m);
        await client.PutAsJsonAsync($"/api/staff/costing/recipes/{sashimi.Id}", new { lines = new[] { new { ingredientId = tuna, quantity = 0.1m } } }, Ct);
        await client.PutAsJsonAsync($"/api/staff/costing/recipes/{rice.Id}", new { lines = new[] { new { prepRecipeId = sushiRice, quantity = 0.2m } } }, Ct);
        var setMenu = await (await client.PostAsJsonAsync("/api/staff/menu/set-menus", new
        {
            name = new { en = "Tuna set", ja = "鮪膳" },
            kind = "kaiseki",
            grossPricePerGuest = 60m,
            courses = new[] { new { dishId = sashimi.Id }, new { dishId = rice.Id } },
        }, Ct)).Content.ReadFromJsonAsync<IdBody>(Ct);

        var costs = await client.GetFromJsonAsync<CostReport>("/api/staff/costing/dish-costs?on=2026-06-01", Ct);

        costs!.SetMenus.Single(s => s.SetMenuId == setMenu!.Id).Cost.ShouldBe(8.34m); // 7.50 + 0.84
    }

    [Fact]
    public async Task Dishes_without_a_recipe_have_no_cost_rather_than_a_cost_of_zero()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(client).DishAsync("Edamame", "枝豆", ["soybeans"]);

        var costs = await client.GetFromJsonAsync<CostReport>("/api/staff/costing/dish-costs", Ct);

        var row = costs!.Dishes.Single(d => d.DishId == dish.Id);
        row.HasRecipe.ShouldBeFalse();
        row.Cost.ShouldBeNull();
        row.FoodCostPercent.ShouldBeNull();
    }

    [Fact]
    public async Task A_prep_recipe_cannot_be_made_from_another_prep_recipe()
    {
        var (client, _, sushiRice) = await KitchenBasicsAsync();

        var response = await client.PostAsJsonAsync("/api/staff/costing/prep-recipes", new
        {
            name = "Rice balls",
            outputQuantity = 1m,
            outputUnit = "kg",
            lines = new[] { new { prepRecipeId = sushiRice, quantity = 1m } },
        }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Errors!.Keys.ShouldBe(["lines"]);
    }

    [Fact]
    public async Task A_recipe_line_must_name_exactly_one_known_ingredient_or_prep_recipe()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(client).DishAsync("Mystery", "謎", []);

        var response = await client.PutAsJsonAsync($"/api/staff/costing/recipes/{dish.Id}", new { lines = new[] { new { ingredientId = Guid.NewGuid(), quantity = 0.1m } } }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    /// <summary>Tuna at 60/kg with 80% yield; sushi rice as a Prep Recipe costing 4.20/kg.</summary>
    private async Task<(HttpClient Client, Guid Tuna, Guid SushiRice)> KitchenBasicsAsync()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var tuna = await IngredientAsync(client, "Tuna " + Guid.NewGuid().ToString("N")[..6], 60m, 80m);
        var rice = await IngredientAsync(client, "Rice " + Guid.NewGuid().ToString("N")[..6], 4m, 100m);
        var vinegar = await IngredientAsync(client, "Vinegar " + Guid.NewGuid().ToString("N")[..6], 6m, 100m);
        var prep = await client.PostAsJsonAsync("/api/staff/costing/prep-recipes", new
        {
            name = "Sushi rice " + Guid.NewGuid().ToString("N")[..6],
            outputQuantity = 2m,
            outputUnit = "kg",
            lines = new[] { new { ingredientId = rice, quantity = 1.8m }, new { ingredientId = vinegar, quantity = 0.2m } },
        }, Ct);
        prep.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (client, tuna, (await prep.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id);
    }

    private static async Task<Guid> IngredientAsync(HttpClient client, string name, decimal price, decimal yieldPercent)
    {
        var response = await client.PostAsJsonAsync("/api/staff/costing/ingredients", new { name, unit = "kg", yieldPercent, pricePerUnit = price, effectiveFrom = LongAgo }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;
    }

    private sealed record IdBody(Guid Id);

    private sealed record DishCostRow(Guid DishId, decimal NetPrice, bool HasRecipe, decimal? Cost, decimal? FoodCostPercent, decimal TargetFoodCostPercent, bool OverTarget);

    private sealed record SetMenuCostRow(Guid SetMenuId, decimal NetPrice, decimal? Cost, decimal? FoodCostPercent);

    private sealed record CostReport(DateOnly On, List<DishCostRow> Dishes, List<SetMenuCostRow> SetMenus);
}
