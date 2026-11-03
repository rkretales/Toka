using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Reporting;
using Toka.Api.Platform.Data;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Reporting;

public sealed class DemoHistorySeedTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_demo_history_goes_into_the_database_within_its_constraints_once()
    {
        await using var scope = api.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
        var today = new DateOnly(2026, 11, 3);
        await DemoMenuSeeder.SeedAsync(db, Ct);
        await DemoCostingSeeder.SeedAsync(db, today, Ct);
        await DemoCateringSeeder.SeedAsync(db, Ct);

        await DemoHistorySeeder.SeedAsync(db, api.Clock.GetUtcNow(), Ct); // the exclusion constraint would reject a double-booked table
        await DemoHistorySeeder.SeedAsync(db, api.Clock.GetUtcNow(), Ct);

        var covers = await db.Bills.SumAsync(b => b.Covers, Ct);
        covers.ShouldBeInRange(8_000, 10_000);
        (await db.Orders.CountAsync(Ct)).ShouldBeInRange(2_200, 2_800);
        (await db.CateringEvents.CountAsync(Ct)).ShouldBe(DemoHistory.CateringEvents);
        var costed = await db.Bills.SelectMany(b => b.Lines).Where(l => l.Kind == Toka.Api.Features.Sales.SaleLineKind.SetMenu).CountAsync(l => l.CostSnapshot != null, Ct);
        costed.ShouldBeGreaterThan(0);

        // A week later the demo would have gone quiet; seeding again rolls the history forward to the new today.
        await DemoHistorySeeder.SeedAsync(db, api.Clock.GetUtcNow().AddDays(7), Ct);
        var newest = await db.Bills.MaxAsync(b => b.ClosedAt, Ct);
        newest.ShouldBeGreaterThan(api.Clock.GetUtcNow().AddDays(5));
        (await db.CateringEvents.CountAsync(Ct)).ShouldBe(DemoHistory.CateringEvents);
    }
}
