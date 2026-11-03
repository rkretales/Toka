using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Menu;

public sealed class DishTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Manager_adds_a_dish_and_sees_it_with_its_allergens_and_net_price()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var section = await CreateSectionAsync(client, "Sashimi", "お造り");

        var created = await client.PostAsJsonAsync("/api/staff/menu/dishes", NewDish(section.Id, "Sea bream, kelp-cured", "鯛の昆布締め", 24.00m, "food", ["fish", "soybeans"]), Ct);

        created.StatusCode.ShouldBe(HttpStatusCode.Created);
        var dish = await created.Content.ReadFromJsonAsync<DishBody>(Ct);
        dish!.Name.En.ShouldBe("Sea bream, kelp-cured");
        dish.Name.Ja.ShouldBe("鯛の昆布締め");
        dish.Allergens.ShouldBe(["fish", "soybeans"]);
        dish.GrossPrice.ShouldBe(new MoneyBody(24.00m, "EUR"));
        dish.NetPrice.ShouldBe(new MoneyBody(22.02m, "EUR"));
        dish.Channels.ShouldBe(["dine-in", "online"]);

        var list = await client.GetFromJsonAsync<List<DishBody>>("/api/staff/menu/dishes", Ct);
        list!.ShouldContain(d => d.Id == dish.Id);
    }

    [Fact]
    public async Task Unknown_allergens_and_vat_categories_are_validation_problems()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var section = await CreateSectionAsync(client, "Grill", "焼物");

        var response = await client.PostAsJsonAsync("/api/staff/menu/dishes", NewDish(section.Id, "Duck", "鴨", 30m, "tobacco", ["fish", "pollen"]), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<ProblemBody>(Ct);
        problem!.Errors!.Keys.ShouldBe(["allergens", "vatCategory"], ignoreOrder: true);
    }

    [Fact]
    public async Task A_dish_needs_both_an_english_and_a_japanese_name_and_a_positive_price()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var section = await CreateSectionAsync(client, "Rice", "食事");

        var response = await client.PostAsJsonAsync("/api/staff/menu/dishes", NewDish(section.Id, "Rice", "", 0m, "food", []), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<ProblemBody>(Ct);
        problem!.Errors!.Keys.ShouldContain("name.ja");
        problem.Errors.Keys.ShouldContain("grossPrice");
    }

    [Fact]
    public async Task Changing_a_dish_replaces_its_details()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var section = await CreateSectionAsync(client, "Simmered", "煮物");
        var dish = await (await client.PostAsJsonAsync("/api/staff/menu/dishes", NewDish(section.Id, "Daikon", "大根", 14m, "food", []), Ct))
            .Content.ReadFromJsonAsync<DishBody>(Ct);

        var response = await client.PutAsJsonAsync($"/api/staff/menu/dishes/{dish!.Id}", NewDish(section.Id, "Simmered daikon", "ふろふき大根", 16m, "food", ["soybeans"]), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var updated = await response.Content.ReadFromJsonAsync<DishBody>(Ct);
        updated!.Name.En.ShouldBe("Simmered daikon");
        updated.GrossPrice.Amount.ShouldBe(16m);
        updated.Allergens.ShouldBe(["soybeans"]);
    }

    [Fact]
    public async Task Archived_dishes_leave_the_list_but_are_not_deleted()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var section = await CreateSectionAsync(client, "Dessert", "甘味");
        var dish = await (await client.PostAsJsonAsync("/api/staff/menu/dishes", NewDish(section.Id, "Warabi mochi", "わらび餅", 11m, "food", []), Ct))
            .Content.ReadFromJsonAsync<DishBody>(Ct);

        (await client.DeleteAsync($"/api/staff/menu/dishes/{dish!.Id}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await client.GetFromJsonAsync<List<DishBody>>("/api/staff/menu/dishes", Ct))!.ShouldNotContain(d => d.Id == dish.Id);
        (await client.GetFromJsonAsync<List<DishBody>>("/api/staff/menu/dishes?includeArchived=true", Ct))!.ShouldContain(d => d.Id == dish.Id && d.IsArchived);
    }

    [Theory]
    [InlineData(StaffRole.Host)]
    [InlineData(StaffRole.Kitchen)]
    public async Task Only_managers_edit_the_menu(StaffRole role)
    {
        var client = await api.CreateStaffClientAsync(role);

        var response = await client.PostAsJsonAsync("/api/staff/menu/dishes", NewDish(Guid.NewGuid(), "X", "X", 1m, "food", []), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private static async Task<SectionBody> CreateSectionAsync(HttpClient client, string en, string ja)
    {
        var response = await client.PostAsJsonAsync("/api/staff/menu/sections", new { name = new { en, ja }, kind = "food" }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<SectionBody>(Ct))!;
    }

    private static object NewDish(Guid sectionId, string en, string ja, decimal grossPrice, string vatCategory, string[] allergens) => new
    {
        sectionId,
        name = new { en, ja },
        description = new { en = "", ja = "" },
        grossPrice,
        vatCategory,
        allergens,
        channels = new[] { "dine-in", "online" },
    };
}
