using System.Text;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Costing;

public sealed class IngredientTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // The factory clock starts on 3 November 2026.
    private static readonly DateOnly Today = new(2026, 11, 3);

    [Fact]
    public async Task A_new_ingredient_starts_its_price_history_with_its_first_price()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PostAsJsonAsync("/api/staff/costing/ingredients",
            new { name = "Sea bream, whole", unit = "kg", yieldPercent = 45m, pricePerUnit = 18.00m, effectiveFrom = Today.AddDays(-30) }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var ingredient = await response.Content.ReadFromJsonAsync<IngredientBody>(Ct);
        ingredient!.Name.ShouldBe("Sea bream, whole");
        ingredient.Unit.ShouldBe("kg");
        ingredient.YieldPercent.ShouldBe(45m);
        ingredient.CurrentPrice.ShouldBe(18.00m);
    }

    [Fact]
    public async Task The_current_price_is_the_latest_one_already_in_effect()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var ingredient = await CreateAsync(client, "Bluefin tuna", 60m, Today.AddDays(-60));

        (await client.PostAsJsonAsync($"/api/staff/costing/ingredients/{ingredient.Id}/prices", new { pricePerUnit = 66m, effectiveFrom = Today.AddDays(-5) }, Ct))
            .StatusCode.ShouldBe(HttpStatusCode.Created);
        (await client.PostAsJsonAsync($"/api/staff/costing/ingredients/{ingredient.Id}/prices", new { pricePerUnit = 72m, effectiveFrom = Today.AddDays(7) }, Ct))
            .StatusCode.ShouldBe(HttpStatusCode.Created);

        var list = await client.GetFromJsonAsync<List<IngredientBody>>("/api/staff/costing/ingredients", Ct);
        list!.Single(i => i.Id == ingredient.Id).CurrentPrice.ShouldBe(66m);
        var history = await client.GetFromJsonAsync<List<PriceBody>>($"/api/staff/costing/ingredients/{ingredient.Id}/prices", Ct);
        history!.Select(p => p.PricePerUnit).ShouldBe([72m, 66m, 60m]);
    }

    [Fact]
    public async Task Two_prices_cannot_start_on_the_same_day()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var ingredient = await CreateAsync(client, "Kombu", 40m, Today);

        var response = await client.PostAsJsonAsync($"/api/staff/costing/ingredients/{ingredient.Id}/prices", new { pricePerUnit = 42m, effectiveFrom = Today }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("costing.price_exists");
    }

    [Fact]
    public async Task A_supplier_price_list_updates_prices_by_ingredient_name_and_reports_what_it_could_not_use()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var rice = await CreateAsync(client, "Koshihikari rice", 4.00m, Today.AddDays(-90));
        var vinegar = await CreateAsync(client, "Rice vinegar", 6.00m, Today.AddDays(-90));
        var csv = """
            name,price_per_unit,effective_from
            Koshihikari rice,4.40,2026-11-01
            rice vinegar ,6.25,2026-11-01
            Wasabi root,180.00,2026-11-01
            Rice vinegar,not-a-price,2026-11-01
            """;

        var response = await client.PostAsync("/api/staff/costing/price-list", new StringContent(csv, Encoding.UTF8, "text/csv"), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var result = await response.Content.ReadFromJsonAsync<ImportBody>(Ct);
        result!.Imported.ShouldBe(2);
        result.UnknownIngredients.ShouldBe(["Wasabi root"]);
        result.InvalidLines.ShouldHaveSingleItem().Line.ShouldBe(5);
        var list = await client.GetFromJsonAsync<List<IngredientBody>>("/api/staff/costing/ingredients", Ct);
        list!.Single(i => i.Id == rice.Id).CurrentPrice.ShouldBe(4.40m);
        list!.Single(i => i.Id == vinegar.Id).CurrentPrice.ShouldBe(6.25m);
    }

    [Fact]
    public async Task Yield_must_be_more_than_zero_and_at_most_one_hundred_percent()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PostAsJsonAsync("/api/staff/costing/ingredients",
            new { name = "Ghost", unit = "kg", yieldPercent = 0m, pricePerUnit = 1m, effectiveFrom = Today }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Errors!.Keys.ShouldContain("yieldPercent");
    }

    [Fact]
    public async Task Only_managers_see_ingredient_costs()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        (await host.GetAsync("/api/staff/costing/ingredients", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await kitchen.GetAsync("/api/staff/costing/ingredients", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private static async Task<IngredientBody> CreateAsync(HttpClient client, string name, decimal price, DateOnly from)
    {
        var response = await client.PostAsJsonAsync("/api/staff/costing/ingredients", new { name, unit = "kg", yieldPercent = 100m, pricePerUnit = price, effectiveFrom = from }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IngredientBody>(Ct))!;
    }

    private sealed record IngredientBody(Guid Id, string Name, string Unit, decimal YieldPercent, decimal? CurrentPrice);

    private sealed record PriceBody(DateOnly EffectiveFrom, decimal PricePerUnit);

    private sealed record InvalidLine(int Line, string Message);

    private sealed record ImportBody(int Imported, List<string> UnknownIngredients, List<InvalidLine> InvalidLines);
}
