using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Bookings;

public sealed class AvailabilityTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // The factory clock starts on Tuesday 3 November 2026, 10:00 in the restaurant.
    private const string NextTuesday = "2026-11-10";
    private const string NextMonday = "2026-11-09";

    [Fact]
    public async Task A_quiet_tuesday_offers_every_dinner_time_in_the_dining_room()
    {
        var times = await AvailabilityAsync(NextTuesday, "dining-room", 2);

        times.Select(t => t.Time).ShouldBe(["18:00", "18:15", "18:30", "18:45", "19:00", "19:15", "19:30", "19:45", "20:00", "20:15", "20:30", "20:45", "21:00", "21:15", "21:30"]);
        times.ShouldAllBe(t => t.Available);
    }

    [Fact]
    public async Task The_counter_offers_its_two_seatings_with_the_seats_left()
    {
        var times = await AvailabilityAsync(NextTuesday, "counter", 2);

        times.Select(t => (t.Time, t.SeatsLeft)).ShouldBe([("18:00", 8), ("20:45", 8)]);
    }

    [Fact]
    public async Task Nothing_is_offered_on_a_monday_or_on_a_closure()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        (await manager.PostAsJsonAsync("/api/staff/closures", new { date = "2026-11-11", service = (string?)null, reason = "Private event" }, Ct))
            .StatusCode.ShouldBe(HttpStatusCode.Created);

        (await AvailabilityAsync(NextMonday, "dining-room", 2)).ShouldBeEmpty();
        (await AvailabilityAsync("2026-11-11", "dining-room", 2)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Online_guests_are_not_offered_times_less_than_two_hours_away()
    {
        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 17, 30, 0, TimeSpan.Zero)); // 18:30 in the restaurant

        var times = await AvailabilityAsync("2026-11-03", "dining-room", 2);

        times.Where(t => t.Available).Select(t => t.Time).First().ShouldBe("20:30");
    }

    [Fact]
    public async Task A_party_too_large_for_the_area_is_a_validation_problem()
    {
        var response = await api.CreateClient().GetAsync($"/api/availability?date={NextTuesday}&area=counter&partySize=6", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Errors!.Keys.ShouldBe(["partySize"]);
    }

    private async Task<List<TimeBody>> AvailabilityAsync(string date, string area, int partySize) =>
        (await api.CreateClient().GetFromJsonAsync<List<TimeBody>>($"/api/availability?date={date}&area={area}&partySize={partySize}", Ct))!;

    private sealed record TimeBody(string Time, bool Available, int? SeatsLeft);
}
