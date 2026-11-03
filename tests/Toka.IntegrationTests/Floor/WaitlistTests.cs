using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Floor;

public sealed class WaitlistTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Hosts_see_a_waiting_guest_become_seatable_when_a_cancellation_frees_capacity()
    {
        var guest = api.CreateApiClient();
        var first = await PaidCounterAsync(guest, "18:00", 4, "a@example.com");
        await PaidCounterAsync(guest, "18:00", 4, "b@example.com");
        await PaidCounterAsync(guest, "20:45", 4, "c@example.com");
        await PaidCounterAsync(guest, "20:45", 4, "d@example.com"); // both dinner seatings are full

        var join = await guest.PostAsJsonAsync("/api/waitlist", new { date = "2026-11-20", service = "Dinner", area = "counter", partySize = 2, name = "Ren Ito", email = "ren@example.com", phone = "" }, Ct);
        join.StatusCode.ShouldBe(HttpStatusCode.Created);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        (await WaitlistAsync(host)).ShouldHaveSingleItem().CanSeatNow.ShouldBeFalse();

        await guest.DeleteAsync($"/api/bookings/manage/{first.ManageToken}", Ct);

        var entry = (await WaitlistAsync(host)).ShouldHaveSingleItem();
        entry.CanSeatNow.ShouldBeTrue();
        entry.Name.ShouldBe("Ren Ito");
    }

    [Fact]
    public async Task Hosts_record_that_they_contacted_a_waiting_guest()
    {
        var guest = api.CreateApiClient();
        var join = await guest.PostAsJsonAsync("/api/waitlist", new { date = "2026-11-21", service = "Lunch", area = "dining-room", partySize = 4, name = "Sora", email = "sora@example.com", phone = "" }, Ct);
        var created = await join.Content.ReadFromJsonAsync<EntryBody>(Ct);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        (await host.PostAsJsonAsync($"/api/staff/waitlist/{created!.Id}/status", new { status = "contacted" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await host.GetFromJsonAsync<List<EntryBody>>("/api/staff/waitlist?date=2026-11-21", Ct))!.Single().Status.ShouldBe("contacted");
    }

    [Fact]
    public async Task A_waitlist_request_must_name_a_real_service()
    {
        var response = await api.CreateApiClient().PostAsJsonAsync("/api/waitlist", new { date = "2026-11-21", service = "Breakfast", area = "dining-room", partySize = 2, name = "X", email = "x@example.com", phone = "" }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private static async Task<BookingResponse> PaidCounterAsync(HttpClient client, string time, int partySize, string email)
    {
        var booking = await client.BookOkAsync("counter", "2026-11-20", time, partySize, email);
        (await client.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();
        return booking;
    }

    private static async Task<List<EntryBody>> WaitlistAsync(HttpClient host) =>
        (await host.GetFromJsonAsync<List<EntryBody>>("/api/staff/waitlist?date=2026-11-20", Ct))!;

    private sealed record EntryBody(Guid Id, string Name, string Service, string Area, int PartySize, string Status, bool CanSeatNow);
}
