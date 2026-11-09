using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Guests;

public sealed class GuestProfileTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Bookings_with_the_same_email_build_one_profile_with_visits_and_spend()
    {
        var visit = new Visits(api);
        await visit.CompletedAsync("2026-11-24", "yuki@example.com", spendGross: 109m);
        await visit.CompletedAsync("2026-11-25", "Yuki@Example.com", spendGross: 218m);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);

        var found = await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=yuki", Ct);

        var guest = found.ShouldHaveSingleItem();
        guest.Visits.ShouldBe(2);
        guest.Spend!.Amount.ShouldBe(300m); // net: 100 + 200
        // The list comes a page at a time: past the last match there is nothing more.
        (await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=yuki&skip=1", Ct))!.ShouldBeEmpty();
    }

    [Fact]
    public async Task The_guest_book_can_open_on_whoever_came_most_recently()
    {
        var visit = new Visits(api);
        await visit.CompletedAsync("2026-11-26", "aaron.recent@example.com", spendGross: 50m);
        await visit.CompletedAsync("2026-11-27", "zora.recent@example.com", spendGross: 50m);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);

        var recent = await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=.recent@&sort=recent", Ct);
        var byName = await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=.recent@", Ct);

        recent!.Select(g => g.Email).ShouldBe(["zora.recent@example.com", "aaron.recent@example.com"]);
        byName!.Select(g => g.Email).ShouldBe(["aaron.recent@example.com", "zora.recent@example.com"]);
    }

    [Fact]
    public async Task Hosts_see_the_profile_but_not_the_spend()
    {
        var visit = new Visits(api);
        await visit.CompletedAsync("2026-11-26", "haru@example.com", spendGross: 109m);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var guest = (await host.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=haru", Ct))!.Single();
        var profile = await host.GetFromJsonAsync<ProfileBody>($"/api/staff/guests/{guest.Id}", Ct);

        guest.Spend.ShouldBeNull();
        profile!.Spend.ShouldBeNull();
        profile.History.ShouldHaveSingleItem().Spend.ShouldBeNull();
    }

    [Fact]
    public async Task Allergies_declared_on_a_booking_are_remembered_and_shown_on_later_bookings()
    {
        var guest = api.CreateApiClient();
        await guest.PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-24", "18:00", 2, ["sesame"], "nao@example.com"), Ct);
        var later = await (await guest.PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-12-01", "19:00", 2, [], "nao@example.com"), Ct))
            .Content.ReadFromJsonAsync<BookingResponse>(Ct);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        var sheet = await host.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-12-01", Ct);

        sheet!.Bookings.Single(b => b.Id == later!.Id).Allergies.ShouldBe(["sesame"]);
    }

    [Fact]
    public async Task Staff_tag_guests_and_keep_notes()
    {
        var visit = new Visits(api);
        await visit.CompletedAsync("2026-11-27", "critic@example.com", spendGross: 109m);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        var guest = (await host.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=critic", Ct))!.Single();

        var response = await host.PutAsJsonAsync($"/api/staff/guests/{guest.Id}", new { tags = new[] { "vip", "press" }, notes = "Writes for a food guide.", preferences = "Counter seat", allergies = new[] { "milk" } }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var profile = await host.GetFromJsonAsync<ProfileBody>($"/api/staff/guests/{guest.Id}", Ct);
        profile!.Tags.ShouldBe(["vip", "press"]);
        profile.Notes.ShouldBe("Writes for a food guide.");
        profile.Allergies.ShouldBe(["milk"]);
    }

    [Fact]
    public async Task Five_visits_in_a_year_make_a_regular()
    {
        var visit = new Visits(api);
        for (var day = 1; day <= 5; day++)
        {
            await visit.CompletedAsync($"2026-12-0{day + 1}", "often@example.com", spendGross: 109m);
        }

        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var guest = (await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=often", Ct))!.Single();

        guest.Tags.ShouldContain("regular");
    }

    /// <summary>Makes a visit that has happened: booked, seated, bill closed.</summary>
    private sealed class Visits(TokaApiFactory api)
    {
        private Guid? _dish;

        public async Task CompletedAsync(string date, string email, decimal spendGross)
        {
            var host = await api.CreateStaffClientAsync(StaffRole.Host);
            var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
            _dish ??= (await new MenuBuilder(manager).DishAsync($"Profile dish {Guid.NewGuid():N}", "料理", [], grossPrice: 109m)).Id;
            var booking = await host.BookOkAsync("dining-room", date, "19:00", 2, email: email);
            (await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/status", new { status = "seated" }, Ct)).EnsureSuccessStatusCode();
            (await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new { lines = new[] { new { dishId = _dish, quantity = (int)(spendGross / 109m) } }, paymentMethod = "card" }, Ct))
                .EnsureSuccessStatusCode();
        }
    }

    private sealed record GuestRow(Guid Id, string Name, string Email, int Visits, DateOnly? LastVisit, List<string> Tags, MoneyBody? Spend);

    private sealed record VisitBody(string Reference, DateOnly Date, string Status, int PartySize, MoneyBody? Spend);

    private sealed record ProfileBody(Guid Id, string Name, string Email, List<string> Tags, List<string> Allergies, string Notes, string Preferences, MoneyBody? Spend, List<VisitBody> History);

    private sealed record FloorBooking(Guid Id, List<string> Allergies);

    private sealed record FloorBody(List<FloorBooking> Bookings);
}
