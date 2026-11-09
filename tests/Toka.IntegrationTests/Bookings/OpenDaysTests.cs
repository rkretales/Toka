using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Bookings;

/// <summary>Its own factory: the clock only moves forward, and this test walks it through a day.</summary>
public sealed class OpenDaysTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_calendar_lists_the_days_an_area_still_takes_online_bookings()
    {
        // The factory clock starts on Tuesday 3 November 2026, 10:00 in the restaurant.
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        (await manager.PostAsJsonAsync("/api/staff/closures", new { date = "2026-11-13", service = (string?)null, reason = "Staff outing" }, Ct)).EnsureSuccessStatusCode();
        (await manager.PostAsJsonAsync("/api/staff/closures", new { date = "2026-11-14", service = "Dinner", reason = "Wedding" }, Ct)).EnsureSuccessStatusCode();

        var counter = await OpenDaysAsync("counter");
        counter.From.ShouldBe("2026-11-03");
        counter.To.ShouldBe("2027-01-02");
        counter.Open.ShouldContain("2026-11-03"); // tonight is more than two hours away
        counter.Open.ShouldNotContain("2026-11-09"); // Monday
        counter.Open.ShouldNotContain("2026-11-13");
        counter.Open.ShouldNotContain("2026-11-14"); // the counter serves dinner only
        counter.Open.ShouldContain("2027-01-01");
        counter.Open.ShouldNotContain("2027-01-02"); // its seatings start more than 60 days from now

        var dining = await OpenDaysAsync("dining-room");
        dining.Open.ShouldContain("2026-11-14"); // lunch is still on

        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 19, 0, 0, TimeSpan.Zero)); // 20:00: the last time, 21:30, is inside the cutoff
        var late = await OpenDaysAsync("dining-room");
        late.Open.ShouldNotContain("2026-11-03");
        late.Open.ShouldContain("2026-11-04");
    }

    private async Task<OpenDaysBody> OpenDaysAsync(string area) =>
        (await api.CreateClient().GetFromJsonAsync<OpenDaysBody>($"/api/availability/days?area={area}", Ct))!;

    private sealed record OpenDaysBody(string From, string To, List<string> Open);
}
