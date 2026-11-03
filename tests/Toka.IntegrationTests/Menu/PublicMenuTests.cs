using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Menu;

public sealed class PublicMenuTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Guests_see_the_dine_in_menu_without_signing_in_and_without_archived_or_online_only_dishes()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(manager);
        var both = await menu.DishAsync("Agedashi tofu", "揚げ出し豆腐", ["soybeans", "gluten"]);
        var onlineOnly = await menu.DishAsync("Bento", "弁当", [], channels: ["online"]);
        var archived = await menu.DishAsync("Retired", "終売", []);
        await manager.DeleteAsync($"/api/staff/menu/dishes/{archived.Id}", Ct);

        var response = await api.CreateClient().GetFromJsonAsync<PublicMenu>("/api/menu?channel=dine-in", Ct);

        var dishes = response!.Sections.SelectMany(s => s.Dishes).ToList();
        dishes.ShouldContain(d => d.Id == both.Id && d.Allergens.SequenceEqual(new[] { "gluten", "soybeans" }) && d.GrossPrice.Amount == 18m);
        dishes.ShouldNotContain(d => d.Id == onlineOnly.Id);
        dishes.ShouldNotContain(d => d.Id == archived.Id);
    }

    [Fact]
    public async Task The_online_menu_has_online_dishes_and_no_set_menus()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(manager);
        var bento = await menu.DishAsync("Salmon bento", "鮭弁当", ["fish"], channels: ["online"]);
        var counterOnly = await menu.DishAsync("Otoro nigiri", "大トロ握り", ["fish"], channels: ["dine-in"]);
        (await manager.PostAsJsonAsync("/api/staff/menu/set-menus", new
        {
            name = new { en = "Kaiseki", ja = "懐石" },
            kind = "kaiseki",
            grossPricePerGuest = 125m,
            courses = new[] { new { dishId = counterOnly.Id } },
        }, Ct)).EnsureSuccessStatusCode();

        var online = await api.CreateClient().GetFromJsonAsync<PublicMenu>("/api/menu?channel=online", Ct);
        var dineIn = await api.CreateClient().GetFromJsonAsync<PublicMenu>("/api/menu?channel=dine-in", Ct);

        online!.Sections.SelectMany(s => s.Dishes).Select(d => d.Id).ShouldContain(bento.Id);
        online.Sections.SelectMany(s => s.Dishes).Select(d => d.Id).ShouldNotContain(counterOnly.Id);
        online.SetMenus.ShouldBeEmpty();
        dineIn!.SetMenus.ShouldHaveSingleItem().Name.Ja.ShouldBe("懐石");
    }

    [Fact]
    public async Task Sections_without_dishes_for_the_channel_are_left_out()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var empty = await new MenuBuilder(manager).SectionAsync("Empty section", "空");

        var menu = await api.CreateClient().GetFromJsonAsync<PublicMenu>("/api/menu?channel=dine-in", Ct);

        menu!.Sections.ShouldNotContain(s => s.Id == empty.Id);
    }

    [Fact]
    public async Task An_unknown_channel_is_a_validation_problem()
    {
        var response = await api.CreateClient().GetAsync("/api/menu?channel=drive-through", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private sealed record PublicDish(Guid Id, TextBody Name, TextBody Description, MoneyBody GrossPrice, List<string> Allergens);

    private sealed record PublicSection(Guid Id, TextBody Name, string Kind, List<PublicDish> Dishes);

    private sealed record PublicCourse(int Position, TextBody? CourseName, TextBody Dish);

    private sealed record PublicSetMenu(Guid Id, TextBody Name, TextBody Description, string Kind, MoneyBody GrossPricePerGuest, List<string> Allergens, List<PublicCourse> Courses);

    private sealed record PublicMenu(List<PublicSection> Sections, List<PublicSetMenu> SetMenus);
}
