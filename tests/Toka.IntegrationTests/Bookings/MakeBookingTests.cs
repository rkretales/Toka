using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Bookings;

public sealed class MakeBookingTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_small_dining_room_booking_is_confirmed_at_once_without_a_deposit()
    {
        var booking = await api.CreateApiClient().BookOkAsync("dining-room", "2026-11-10", "19:00", 2);

        booking.Status.ShouldBe("confirmed");
        booking.DepositDue.Amount.ShouldBe(0m);
        booking.Reference.ShouldMatch("^TK-[A-Z2-9]{6}$");
        booking.StartsAt.ShouldBe(new DateTimeOffset(2026, 11, 10, 18, 0, 0, TimeSpan.Zero)); // 19:00 in Amsterdam (UTC+1)
    }

    [Fact]
    public async Task Each_party_gets_the_smallest_free_table_so_larger_tables_stay_free()
    {
        var client = api.CreateApiClient();
        for (var i = 0; i < 4; i++)
        {
            await client.BookOkAsync("dining-room", "2026-11-11", "19:00", 2); // fills the four two-tops
        }

        (await IsAvailableAsync("2026-11-11", "19:00", 4)).ShouldBeTrue();
        await client.BookOkAsync("dining-room", "2026-11-11", "19:00", 2);     // a fifth couple takes a four-top
        (await IsAvailableAsync("2026-11-11", "19:00", 6)).ShouldBeTrue();
    }

    [Fact]
    public async Task Parallel_requests_for_the_last_tables_produce_exactly_as_many_bookings_as_there_are_tables()
    {
        // Two six-top Tables; ten parties of six ask for 19:00 at the same moment.
        var client = api.CreateApiClient();
        var responses = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => client.BookAsync("dining-room", "2026-11-12", "19:00", 6)));

        responses.Count(r => r.StatusCode == HttpStatusCode.Created).ShouldBe(2);
        var refused = responses.Where(r => r.StatusCode != HttpStatusCode.Created).ToList();
        refused.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Conflict);
        (await refused[0].Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("booking.capacity_taken");

        (await IsAvailableAsync("2026-11-12", "19:00", 6)).ShouldBeFalse();
        (await IsAvailableAsync("2026-11-12", "21:30", 6)).ShouldBeTrue(); // 19:00 + 2½ h ends exactly at 21:30
    }

    [Fact]
    public async Task Parallel_counter_bookings_never_sell_more_than_eight_seats()
    {
        var client = api.CreateApiClient();
        var responses = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => client.BookAsync("counter", "2026-11-13", "18:00", 2, email: $"guest{i}@example.com")));

        responses.Count(r => r.StatusCode == HttpStatusCode.Created).ShouldBe(4);
        var seats = await api.CreateClient().GetFromJsonAsync<List<TimeBody>>("/api/availability?date=2026-11-13&area=counter&partySize=1", Ct);
        seats!.Single(s => s.Time == "18:00").SeatsLeft.ShouldBe(0);
    }

    [Fact]
    public async Task Counter_and_tatami_bookings_wait_for_their_deposit()
    {
        var counter = await api.CreateApiClient().BookOkAsync("counter", "2026-11-14", "20:45", 2);
        var tatami = await api.CreateApiClient().BookOkAsync("tatami-room", "2026-11-14", "19:00", 6);

        counter.Status.ShouldBe("pending-payment");
        counter.DepositDue.Amount.ShouldBe(100m);
        tatami.Status.ShouldBe("pending-payment");
        tatami.DepositDue.Amount.ShouldBe(300m);
    }

    [Fact]
    public async Task There_are_two_tatami_rooms()
    {
        var client = api.CreateApiClient();
        await client.BookOkAsync("tatami-room", "2026-11-17", "19:00", 6);
        await client.BookOkAsync("tatami-room", "2026-11-17", "19:00", 8);

        var third = await client.BookAsync("tatami-room", "2026-11-17", "19:00", 4);

        third.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Theory]
    [InlineData("counter", "18:00", 2, new[] { "fish" }, "booking.counter_allergy")]
    [InlineData("dining-room", "19:10", 2, new string[0], "booking.not_a_start_time")]
    [InlineData("dining-room", "19:00", 8, new string[0], "booking.party_size")]
    [InlineData("tatami-room", "19:00", 3, new string[0], "booking.party_size")]
    public async Task Requests_the_rules_do_not_allow_are_refused_with_a_reason(string area, string time, int partySize, string[] allergies, string code)
    {
        var response = await api.CreateApiClient().BookAsync(area, "2026-11-18", time, partySize, allergies);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe(code);
    }

    [Fact]
    public async Task Hosts_can_book_a_larger_party_by_combining_tables_and_a_deposit_is_due()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var booking = await host.BookOkAsync("dining-room", "2026-11-19", "19:30", 9);

        booking.DepositDue.Amount.ShouldBe(270m);
    }

    [Fact]
    public async Task Times_are_kept_right_across_the_change_to_summer_time()
    {
        // 28 March 2027: clocks go forward in the EU. Hosts may book beyond the 60-day window.
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var booking = await host.BookOkAsync("dining-room", "2027-03-28", "19:00", 2);

        booking.StartsAt.ShouldBe(new DateTimeOffset(2027, 3, 28, 17, 0, 0, TimeSpan.Zero)); // UTC+2 from that morning
    }

    private async Task<bool> IsAvailableAsync(string date, string time, int partySize)
    {
        var times = await api.CreateClient().GetFromJsonAsync<List<TimeBody>>($"/api/availability?date={date}&area=dining-room&partySize={partySize}", Ct);
        return times!.Single(t => t.Time == time).Available;
    }

    private sealed record TimeBody(string Time, bool Available, int? SeatsLeft);
}
