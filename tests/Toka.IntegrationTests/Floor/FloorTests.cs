using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Floor;

public sealed class FloorTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_day_sheet_lists_bookings_in_local_time_with_their_tables_and_allergies()
    {
        var guest = api.CreateApiClient();
        var response = await guest.PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-12", "19:30", 3, ["sesame"], "aya@example.com"), Ct);
        var booking = await response.Content.ReadFromJsonAsync<BookingResponse>(Ct);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var sheet = await host.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-12", Ct);

        var row = sheet!.Bookings.Single(b => b.Id == booking!.Id);
        row.LocalTime.ShouldBe("19:30");
        row.Tables.ShouldBe(["T5"]);
        row.Allergies.ShouldBe(["sesame"]);
        row.Status.ShouldBe("confirmed");
        sheet.Resources.Count.ShouldBe(12);
    }

    [Fact]
    public async Task Hosts_do_not_see_deposit_amounts_but_managers_do()
    {
        var guest = api.CreateApiClient();
        var booking = await guest.BookOkAsync("counter", "2026-11-13", "18:00", 2);
        await guest.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "card" }, Ct);

        var asHost = await (await api.CreateStaffClientAsync(StaffRole.Host)).GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-13", Ct);
        var asManager = await (await api.CreateStaffClientAsync(StaffRole.Manager)).GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-13", Ct);

        asHost!.Bookings.Single(b => b.Id == booking.Id).DepositPaid.ShouldBeNull();
        asHost.Bookings.Single(b => b.Id == booking.Id).DepositSettled.ShouldBeTrue();
        asManager!.Bookings.Single(b => b.Id == booking.Id).DepositPaid!.Amount.ShouldBe(100m);
    }

    [Fact]
    public async Task Hosts_record_arrival_then_seating_but_cannot_skip_backwards()
    {
        var booking = await api.CreateApiClient().BookOkAsync("dining-room", "2026-11-14", "19:00", 2);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        (await SetStatusAsync(host, booking.Id, "arrived")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await SetStatusAsync(host, booking.Id, "seated")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var backwards = await SetStatusAsync(host, booking.Id, "arrived");

        backwards.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await backwards.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("booking.transition_not_allowed");
    }

    [Fact]
    public async Task A_no_show_is_recorded_only_after_the_grace_period_and_frees_the_table()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        var booking = await host.BookOkAsync("dining-room", "2026-11-03", "18:00", 6);
        await host.BookOkAsync("dining-room", "2026-11-03", "18:00", 6, email: "other@example.com");

        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 17, 20, 0, TimeSpan.Zero)); // 18:20 local
        var early = await SetStatusAsync(host, booking.Id, "no-show");
        early.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await early.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("booking.too_early_for_no_show");

        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 3, 17, 31, 0, TimeSpan.Zero)); // 18:31 local
        (await SetStatusAsync(host, booking.Id, "no-show")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var sheet = await host.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-03", Ct);
        var row = sheet!.Bookings.Single(b => b.Id == booking.Id);
        row.Status.ShouldBe("no-show");
        row.Tables.ShouldBeEmpty(); // its six-top is free for a walk-in
    }

    [Fact]
    public async Task A_walk_in_is_seated_at_once_at_the_smallest_free_table()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var response = await host.PostAsJsonAsync("/api/staff/walk-ins", new { area = "dining-room", partySize = 2, guestName = (string?)null }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var walkIn = await response.Content.ReadFromJsonAsync<FloorBooking>(Ct);
        walkIn!.Status.ShouldBe("seated");
        walkIn.Tables.ShouldHaveSingleItem().ShouldStartWith("T");
        walkIn.IsWalkIn.ShouldBeTrue();
    }

    [Fact]
    public async Task Hosts_are_warned_when_the_same_guest_already_has_a_booking_that_day()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        await host.BookOkAsync("dining-room", "2026-11-18", "18:00", 2, email: "repeat@example.com");

        var second = await host.BookAsync("dining-room", "2026-11-18", "20:30", 2, email: "Repeat@Example.com");

        second.StatusCode.ShouldBe(HttpStatusCode.Created);
        (await second.Content.ReadFromJsonAsync<WarningsBody>(Ct))!.Warnings.ShouldBe(["same-guest-same-day"]);
    }

    [Fact]
    public async Task The_kitchen_does_not_see_the_floor()
    {
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        (await kitchen.GetAsync("/api/staff/floor?date=2026-11-12", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task The_kitchen_sees_covers_by_service_and_the_allergies_without_the_floor()
    {
        var guest = api.CreateApiClient();
        await guest.BookOkAsync("dining-room", "2026-11-19", "12:30", 2);
        (await guest.PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-19", "19:00", 3, ["sesame"], "kenta@example.com"), Ct)).EnsureSuccessStatusCode();
        var kitchen = await api.CreateStaffClientAsync(StaffRole.Kitchen);

        var service = await kitchen.GetFromJsonAsync<ServiceBody>("/api/staff/service?date=2026-11-19", Ct);

        service!.Services.ShouldBe([new ServiceCoversBody("lunch", 1, 2), new ServiceCoversBody("dinner", 1, 3)]);
        var note = service.Allergies.ShouldHaveSingleItem();
        note.LocalTime.ShouldBe("19:00");
        note.PartySize.ShouldBe(3);
        note.Allergies.ShouldBe(["sesame"]);
    }

    private static Task<HttpResponseMessage> SetStatusAsync(HttpClient client, Guid bookingId, string status) =>
        client.PostAsJsonAsync($"/api/staff/bookings/{bookingId}/status", new { status }, Ct);

    private sealed record FloorBooking(Guid Id, string Reference, string Area, string LocalTime, int PartySize, string GuestName, string Status, List<string> Tables, List<string> Allergies, MoneyBody? DepositPaid, bool DepositSettled, bool IsWalkIn);

    private sealed record ResourceBody(Guid Id, string Code, string Area, int Seats);

    private sealed record FloorBody(DateOnly Date, List<FloorBooking> Bookings, List<ResourceBody> Resources);

    private sealed record WarningsBody(List<string> Warnings);

    private sealed record ServiceCoversBody(string Service, int Bookings, int Covers);

    private sealed record AllergyNoteBody(string LocalTime, int PartySize, List<string> Tables, List<string> Allergies, string DietaryNotes);

    private sealed record ServiceBody(DateOnly Date, List<ServiceCoversBody> Services, List<AllergyNoteBody> Allergies);
}
