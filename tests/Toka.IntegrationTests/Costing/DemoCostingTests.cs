using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Platform.Data;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Costing;

public sealed class DemoCostingTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Every_demo_dish_is_costed_and_the_fish_price_rise_creates_new_margin_alerts()
    {
        var today = new DateOnly(2026, 11, 3);
        await using (var scope = api.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            await DemoMenuSeeder.SeedAsync(db, Ct);
            await DemoCostingSeeder.SeedAsync(db, today, Ct);
            await DemoCostingSeeder.SeedAsync(db, today, Ct);
        }

        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var now = await client.GetFromJsonAsync<Report>("/api/staff/costing/dish-costs", Ct);
        var beforeRise = await client.GetFromJsonAsync<Report>($"/api/staff/costing/dish-costs?on={today.AddDays(-100):yyyy-MM-dd}", Ct);

        now!.Dishes.ShouldAllBe(d => d.HasRecipe && d.CostIsComplete);
        now.SetMenus.ShouldAllBe(s => s.Cost != null);
        var newlyOver = now.Dishes.Where(d => d.OverTarget).Select(d => d.Name.En)
            .Except(beforeRise!.Dishes.Where(d => d.OverTarget).Select(d => d.Name.En))
            .ToList();
        newlyOver.ShouldContain("Bluefin tuna, lean and medium-fatty");
        newlyOver.ShouldContain("Sea bream, kelp-cured");
    }

    private sealed record Row(TextBody Name, bool HasRecipe, bool CostIsComplete, bool OverTarget);

    private sealed record SetMenuRow(decimal? Cost);

    private sealed record Report(List<Row> Dishes, List<SetMenuRow> SetMenus);
}
