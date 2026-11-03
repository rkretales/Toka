using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Bookings;

public sealed class ManageBookingTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Cancelling_more_than_48_hours_ahead_refunds_the_whole_deposit_and_frees_the_seats()
    {
        var client = api.CreateApiClient();
        var booking = await PaidCounterBookingAsync(client, "2026-11-24", "18:00", 2);

        var response = await client.DeleteAsync($"/api/bookings/manage/{booking.ManageToken}", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var result = await response.Content.ReadFromJsonAsync<CancelBody>(Ct);
        result!.Status.ShouldBe("cancelled");
        result.Refunded.Amount.ShouldBe(100m);
        (await SeatsLeftAsync("2026-11-24", "18:00")).ShouldBe(8);
        api.Emails.SentTo("guest@example.com").ShouldContain(e => e.Subject.Contains("cancelled", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Cancelling_within_48_hours_keeps_the_deposit()
    {
        var client = api.CreateApiClient();
        var booking = await PaidCounterBookingAsync(client, "2026-11-04", "20:45", 2); // tomorrow evening: already inside the lock

        var result = await (await client.DeleteAsync($"/api/bookings/manage/{booking.ManageToken}", Ct)).Content.ReadFromJsonAsync<CancelBody>(Ct);

        result!.Refunded.Amount.ShouldBe(0m);
    }

    [Fact]
    public async Task A_booking_can_move_to_another_free_time_but_not_onto_a_full_one()
    {
        var client = api.CreateApiClient();
        var booking = await client.BookOkAsync("dining-room", "2026-11-25", "18:00", 6);
        await client.BookOkAsync("dining-room", "2026-11-25", "20:30", 6);
        await client.BookOkAsync("dining-room", "2026-11-25", "20:30", 6, email: "other@example.com"); // both six-tops taken from 20:30

        var blocked = await client.PatchAsJsonAsync($"/api/bookings/manage/{booking.ManageToken}", new { date = "2026-11-25", time = "20:30" }, Ct);
        blocked.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ManagedAsync(client, booking.ManageToken!)).StartsAt.ShouldBe(booking.StartsAt);

        var moved = await client.PatchAsJsonAsync($"/api/bookings/manage/{booking.ManageToken}", new { date = "2026-11-26", time = "19:00" }, Ct);
        moved.StatusCode.ShouldBe(HttpStatusCode.OK);
        var after = await ManagedAsync(client, booking.ManageToken!);
        after.StartsAt.ShouldBe(new DateTimeOffset(2026, 11, 26, 18, 0, 0, TimeSpan.Zero));
        (after.LocalDate, after.LocalTime).ShouldBe((new DateOnly(2026, 11, 26), "19:00"));
    }

    [Fact]
    public async Task A_larger_party_pays_the_extra_deposit_and_a_smaller_one_is_refunded_before_the_lock()
    {
        var client = api.CreateApiClient();
        var booking = await PaidCounterBookingAsync(client, "2026-11-26", "18:00", 2);

        var larger = await (await client.PatchAsJsonAsync($"/api/bookings/manage/{booking.ManageToken}", new { partySize = 3 }, Ct))
            .Content.ReadFromJsonAsync<ChangeBody>(Ct);
        larger!.DepositChange.Due.Amount.ShouldBe(50m);
        larger.PaymentId.ShouldNotBeNull();

        var smaller = await (await client.PatchAsJsonAsync($"/api/bookings/manage/{booking.ManageToken}", new { partySize = 1 }, Ct))
            .Content.ReadFromJsonAsync<ChangeBody>(Ct);
        smaller!.DepositChange.Refund.Amount.ShouldBe(50m); // paid 100 for two; one guest needs 50
    }

    [Fact]
    public async Task The_guest_gets_a_confirmation_with_their_manage_link_in_their_language()
    {
        var client = api.CreateApiClient();
        var request = BookingApi.Request("dining-room", "2026-11-27", "19:30", 2, email: "hana@example.com");
        var json = System.Text.Json.JsonSerializer.SerializeToNode(request)!;
        json["language"] = "ja";

        var booking = await (await client.PostAsJsonAsync("/api/bookings", json, Ct)).Content.ReadFromJsonAsync<BookingResponse>(Ct);

        var email = api.Emails.SentTo("hana@example.com").ShouldHaveSingleItem();
        email.Subject.ShouldContain("ご予約");
        email.Subject.ShouldContain(booking!.Reference);
        email.Body.ShouldContain($"/booking/{booking.ManageToken}");
    }

    [Fact]
    public async Task A_deposit_booking_is_confirmed_by_email_only_once_paid()
    {
        var client = api.CreateApiClient();
        var booking = await client.BookOkAsync("tatami-room", "2026-11-27", "19:00", 4, email: "kenta@example.com");
        api.Emails.SentTo("kenta@example.com").ShouldBeEmpty();

        await client.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "card" }, Ct);

        api.Emails.SentTo("kenta@example.com").ShouldHaveSingleItem().Body.ShouldContain("200.00");
    }

    [Fact]
    public async Task Changes_through_an_unknown_link_find_nothing()
    {
        var response = await api.CreateApiClient().DeleteAsync("/api/bookings/manage/forged-token", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private static async Task<BookingResponse> PaidCounterBookingAsync(HttpClient client, string date, string time, int partySize)
    {
        var booking = await client.BookOkAsync("counter", date, time, partySize);
        (await client.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();
        return booking;
    }

    private static async Task<ManagedBody> ManagedAsync(HttpClient client, string token) =>
        (await client.GetFromJsonAsync<ManagedBody>($"/api/bookings/manage/{token}", Ct))!;

    private async Task<int?> SeatsLeftAsync(string date, string time) =>
        (await api.CreateClient().GetFromJsonAsync<List<TimeBody>>($"/api/availability?date={date}&area=counter&partySize=1", Ct))!.Single(t => t.Time == time).SeatsLeft;

    private sealed record TimeBody(string Time, int? SeatsLeft);

    private sealed record ManagedBody(string Status, DateTimeOffset StartsAt, DateOnly LocalDate, string LocalTime, int PartySize);

    private sealed record CancelBody(string Status, MoneyBody Refunded);

    private sealed record DepositChangeBody(MoneyBody Due, MoneyBody Refund);

    private sealed record ChangeBody(string Status, DepositChangeBody DepositChange, Guid? PaymentId);
}
