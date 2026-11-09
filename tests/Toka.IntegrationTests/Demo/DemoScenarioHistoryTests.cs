using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Reporting;
using Toka.Api.Platform.Data;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Demo;

/// <summary>Its own factory: it walks the clock forward a week over a full demo history.</summary>
public sealed class DemoScenarioHistoryTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Fresh_scenarios_do_not_keep_a_stale_history_from_rolling_forward()
    {
        var start = api.Clock.GetUtcNow();
        await using (var scope = api.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            await DemoMenuSeeder.SeedAsync(db, Ct);
            await DemoCostingSeeder.SeedAsync(db, DateOnly.FromDateTime(start.UtcDateTime), Ct);
            await DemoCateringSeeder.SeedAsync(db, Ct);
            await DemoHistorySeeder.SeedAsync(db, start, Ct);
        }

        // Six days on, the scenarios are rewritten for that day, with a bill closed that day.
        api.Clock.Advance(TimeSpan.FromDays(6));
        var manager = await api.WithSettings(("Demo:Scenarios", "true")).CreateStaffClientAsync(StaffRole.Manager);
        (await manager.PostAsync("/api/staff/demo/scenarios/reset", null, Ct)).EnsureSuccessStatusCode();

        // The next start-up, a day later: the history's own newest bill is a week old, so it rolls forward.
        await using (var scope = api.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            await DemoHistorySeeder.SeedAsync(db, start.AddDays(7), Ct);
            var newest = await db.Bills.Where(bill => db.Bookings.Any(b => b.Id == bill.BookingId && !b.Reference.StartsWith("TK-TEST"))).MaxAsync(b => b.ClosedAt, Ct);
            newest.ShouldBeGreaterThan(start.AddDays(5));
        }
    }
}
