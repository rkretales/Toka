using System.Text.Json;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Guests;

public sealed class GuestPrivacyTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Merging_two_profiles_moves_every_booking_and_keeps_what_staff_knew()
    {
        var guest = api.CreateApiClient();
        await guest.PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-24", "18:00", 2, ["milk"], "mio.work@example.com"), Ct);
        await guest.PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-25", "18:00", 2, ["sesame"], "mio@example.com"), Ct);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var work = await FindAsync(manager, "mio.work");
        var home = await FindAsync(manager, "mio@");

        var response = await manager.PostAsJsonAsync($"/api/staff/guests/{work.Id}/merge", new { intoGuestId = home.Id }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var merged = await manager.GetFromJsonAsync<ProfileBody>($"/api/staff/guests/{home.Id}", Ct);
        merged!.History.Count.ShouldBe(2);
        merged.Allergies.ShouldBe(["milk", "sesame"]);
        (await manager.GetAsync($"/api/staff/guests/{work.Id}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_guest_can_have_everything_held_about_them_exported()
    {
        await api.CreateApiClient().PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-26", "19:00", 2, ["fish"], "export@example.com"), Ct);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var guest = await FindAsync(manager, "export@");

        var export = await manager.GetFromJsonAsync<JsonElement>($"/api/staff/guests/{guest.Id}/export", Ct);

        export.GetProperty("profile").GetProperty("email").GetString().ShouldBe("export@example.com");
        export.GetProperty("bookings").GetArrayLength().ShouldBe(1);
        export.GetProperty("bookings")[0].GetProperty("allergies")[0].GetString().ShouldBe("fish");
    }

    [Fact]
    public async Task Anonymising_erases_personal_details_but_keeps_the_financial_record()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(manager).DishAsync("Privacy dish", "料理", [], grossPrice: 109m);
        var booking = await host.BookOkAsync("dining-room", "2026-11-27", "19:00", 2, email: "forget.me@example.com");
        await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/status", new { status = "seated" }, Ct);
        await host.PostAsJsonAsync($"/api/staff/bookings/{booking.Id}/bill", new { lines = new[] { new { dishId = dish.Id, quantity = 1 } }, paymentMethod = "card" }, Ct);
        var guest = await FindAsync(manager, "forget.me");

        (await manager.PostAsync($"/api/staff/guests/{guest.Id}/anonymise", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var profile = await manager.GetFromJsonAsync<ProfileBody>($"/api/staff/guests/{guest.Id}", Ct);
        profile!.Name.ShouldBe("Anonymised guest");
        profile.Email.ShouldBeNull();
        profile.Allergies.ShouldBeEmpty();
        profile.Spend!.Amount.ShouldBe(100m);
        var bill = await manager.GetFromJsonAsync<BillBody>($"/api/staff/bookings/{booking.Id}/bill", Ct);
        bill!.Net.Amount.ShouldBe(100m);
        var sheet = await host.GetFromJsonAsync<FloorBody>("/api/staff/floor?date=2026-11-27", Ct);
        sheet!.Bookings.Single(b => b.Id == booking.Id).GuestName.ShouldBe("Anonymised guest");
        (await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=forget", Ct))!.ShouldBeEmpty();
        (await manager.PostAsync($"/api/staff/guests/{guest.Id}/anonymise", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await api.CreateClient().GetAsync($"/api/bookings/manage/{booking.ManageToken}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Orders_are_exported_moved_and_erased_with_their_guest()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(manager).DishAsync("Privacy bento", "弁当", [], grossPrice: 20m, channels: ["online"]);
        var order = await OrderAsync(dish.Id, "order.work@example.com");
        await api.CreateApiClient().PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-26", "20:00", 2, [], "order.home@example.com"), Ct);
        var work = await FindAsync(manager, "order.work");
        var home = await FindAsync(manager, "order.home");

        (await manager.PostAsJsonAsync($"/api/staff/guests/{work.Id}/merge", new { intoGuestId = home.Id }, Ct)).EnsureSuccessStatusCode();
        var export = await manager.GetFromJsonAsync<JsonElement>($"/api/staff/guests/{home.Id}/export", Ct);
        export.GetProperty("orders").GetArrayLength().ShouldBe(1);
        export.GetProperty("orders")[0].GetProperty("guestEmail").GetString().ShouldBe("order.work@example.com");

        (await manager.PostAsync($"/api/staff/guests/{home.Id}/anonymise", null, Ct)).EnsureSuccessStatusCode();

        (await api.CreateClient().GetAsync($"/api/orders/track/{order.TrackingToken}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var listed = await manager.GetFromJsonAsync<List<OrderRow>>("/api/staff/orders?date=2026-11-04", Ct);
        listed!.Single(o => o.Id == order.Id).GuestName.ShouldBe("Anonymised guest");
    }

    [Fact]
    public async Task Catering_events_are_exported_moved_and_erased_with_their_guest()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var package = await CateringApi.PackageAsync(manager, "Privacy platters", 30m);
        var eventId = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, "2027-03-01", 20, "cater.work@example.com", package);
        (await manager.PostAsJsonAsync($"/api/staff/catering/{eventId}/quotes", new { lines = new[] { new { packageId = package, quantity = 20 } }, note = "" }, Ct)).EnsureSuccessStatusCode();
        var link = Catering.QuoteTests.LinkToken(api.Emails.SentTo("cater.work@example.com")[^1].Body);
        await api.CreateApiClient().PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-26", "20:30", 2, [], "cater.home@example.com"), Ct);
        var work = await FindAsync(manager, "cater.work");
        var home = await FindAsync(manager, "cater.home");

        (await manager.PostAsJsonAsync($"/api/staff/guests/{work.Id}/merge", new { intoGuestId = home.Id }, Ct)).EnsureSuccessStatusCode();
        var export = await manager.GetFromJsonAsync<JsonElement>($"/api/staff/guests/{home.Id}/export", Ct);
        export.GetProperty("cateringEvents").GetArrayLength().ShouldBe(1);

        (await manager.PostAsync($"/api/staff/guests/{home.Id}/anonymise", null, Ct)).EnsureSuccessStatusCode();

        (await api.CreateClient().GetAsync($"/api/catering/quotes/{link}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var events = await manager.GetFromJsonAsync<List<OrderRow>>("/api/staff/catering", Ct);
        events!.Single(e => e.Id == eventId).GuestName.ShouldBe("Anonymised guest");
    }

    [Fact]
    public async Task Only_managers_merge_export_or_anonymise()
    {
        await api.CreateApiClient().PostAsJsonAsync("/api/bookings", BookingApi.Request("dining-room", "2026-11-28", "19:00", 2, [], "host.test@example.com"), Ct);
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        var guest = await FindAsync(host, "host.test");

        (await host.GetAsync($"/api/staff/guests/{guest.Id}/export", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await host.PostAsync($"/api/staff/guests/{guest.Id}/anonymise", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await host.PostAsJsonAsync($"/api/staff/guests/{guest.Id}/merge", new { intoGuestId = guest.Id }, Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private async Task<OrderBody> OrderAsync(Guid dishId, string email)
    {
        var response = await api.CreateApiClient().SendAsync(new HttpRequestMessage(HttpMethod.Post, "/api/orders")
        {
            Content = JsonContent.Create(new
            {
                method = "takeaway",
                date = "2026-11-04",
                slot = "18:30",
                items = new[] { new { dishId, quantity = 1 } },
                expectedTotal = 20m,
                guest = new { name = "Ola Berg", email, phone = "+00 700" },
                ageConfirmed = false,
                notes = "Ring twice",
            }),
            Headers = { { "Idempotency-Key", Guid.NewGuid().ToString() } },
        }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<OrderBody>(Ct))!;
    }

    private static async Task<GuestRow> FindAsync(HttpClient client, string search) =>
        (await client.GetFromJsonAsync<List<GuestRow>>($"/api/staff/guests?search={Uri.EscapeDataString(search)}", Ct))!.Single();

    private sealed record GuestRow(Guid Id, string Name, string? Email);

    private sealed record VisitBody(string Reference);

    private sealed record ProfileBody(Guid Id, string Name, string? Email, List<string> Allergies, MoneyBody? Spend, List<VisitBody> History);

    private sealed record BillBody(MoneyBody Net);

    private sealed record FloorBooking(Guid Id, string GuestName);

    private sealed record FloorBody(List<FloorBooking> Bookings);

    private sealed record OrderBody(Guid Id, string TrackingToken);

    private sealed record OrderRow(Guid Id, string GuestName);
}
