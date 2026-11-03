using Toka.Api.Features.Menu;
using Toka.Api.Platform.Data;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Menu;

public sealed class DemoMenuTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_demo_menu_seeds_once_and_serves_three_set_menus_with_declared_allergens()
    {
        for (var run = 0; run < 2; run++)
        {
            await using var scope = api.Services.CreateAsyncScope();
            await DemoMenuSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<TokaDbContext>(), Ct);
        }

        var menu = await api.CreateClient().GetFromJsonAsync<Menu>("/api/menu?channel=dine-in", Ct);

        menu!.SetMenus.Select(s => s.Name.En).ShouldBe(["Short kaiseki", "Autumn kaiseki", "Omakase"]);
        menu.SetMenus.Single(s => s.Name.En == "Omakase").Allergens.ShouldBe(["crustaceans", "eggs", "fish", "soybeans", "milk", "molluscs"]);
        menu.Sections.Select(s => s.Name.En).ShouldNotContain("Bento and platters");
        menu.Sections.SelectMany(s => s.Dishes).Count().ShouldBe(menu.Sections.SelectMany(s => s.Dishes).DistinctBy(d => d.Name.En).Count());
    }

    private sealed record Dish(TextBody Name);

    private sealed record Section(TextBody Name, List<Dish> Dishes);

    private sealed record SetMenu(TextBody Name, List<string> Allergens);

    private sealed record Menu(List<Section> Sections, List<SetMenu> SetMenus);
}
