using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Settings;

public sealed class SettingsTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_new_restaurant_starts_with_the_demo_market_settings()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var settings = await client.GetFromJsonAsync<SettingsBody>("/api/staff/settings", Ct);

        settings.ShouldNotBeNull();
        settings.Currency.ShouldBe("EUR");
        settings.TimeZone.ShouldBe("Europe/Amsterdam");
        settings.VatCategories.Select(c => c.Code).ShouldBe(["alcohol", "delivery-fee", "food", "soft-drink"]);
        settings.VatCategories.Single(c => c.Code == "food").RatePercent.ShouldBe(9m);
        settings.VatCategories.Single(c => c.Code == "alcohol").RatePercent.ShouldBe(21m);
    }

    [Fact]
    public async Task Guests_can_read_the_currency_and_time_zone_but_nothing_commercial()
    {
        var restaurant = await api.CreateClient().GetFromJsonAsync<Dictionary<string, System.Text.Json.JsonElement>>("/api/restaurant", Ct);

        restaurant!.Keys.Order().ShouldBe(["currency", "demo", "name", "scenarios", "timeZone"]);
        restaurant["currency"].GetString().ShouldBe("EUR");
    }

    [Fact]
    public async Task Manager_can_change_a_vat_rate()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PutAsJsonAsync("/api/staff/settings/vat-categories/delivery-fee", new { name = "Delivery fee", ratePercent = 21m }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var settings = await client.GetFromJsonAsync<SettingsBody>("/api/staff/settings", Ct);
        settings!.VatCategories.Single(c => c.Code == "delivery-fee").RatePercent.ShouldBe(21m);
    }

    [Fact]
    public async Task A_vat_rate_above_one_hundred_percent_is_a_validation_problem()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PutAsJsonAsync("/api/staff/settings/vat-categories/food", new { name = "Food", ratePercent = 109m }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<ProblemBody>(Ct);
        problem!.Code.ShouldBe("validation.failed");
        problem.Errors!.Keys.ShouldContain(k => k.Equals("ratePercent", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Manager_can_rename_the_restaurant_and_move_its_time_zone()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PutAsJsonAsync("/api/staff/settings", new { name = "Tōka Kaiseki", timeZone = "Europe/Lisbon" }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var settings = await client.GetFromJsonAsync<SettingsBody>("/api/staff/settings", Ct);
        settings!.Name.ShouldBe("Tōka Kaiseki");
        settings.TimeZone.ShouldBe("Europe/Lisbon");
        (await client.PutAsJsonAsync("/api/staff/settings", new { name = "Tōka", timeZone = "Europe/Amsterdam" }, Ct)).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task A_time_zone_must_be_a_real_iana_zone()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PutAsJsonAsync("/api/staff/settings", new { name = "Tōka", timeZone = "Mars/Olympus_Mons" }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Errors!.Keys.ShouldContain("timeZone");
    }

    [Fact]
    public async Task Changing_an_unknown_vat_category_is_not_found()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);

        var response = await client.PutAsJsonAsync("/api/staff/settings/vat-categories/tobacco", new { name = "Tobacco", ratePercent = 21m }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData(StaffRole.Host)]
    [InlineData(StaffRole.Kitchen)]
    public async Task Only_managers_see_settings(StaffRole role)
    {
        var client = await api.CreateStaffClientAsync(role);

        (await client.GetAsync("/api/staff/settings", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private sealed record SettingsBody(string Name, string Currency, string TimeZone, List<VatCategoryBody> VatCategories);

    private sealed record VatCategoryBody(string Code, string Name, decimal RatePercent);
}
