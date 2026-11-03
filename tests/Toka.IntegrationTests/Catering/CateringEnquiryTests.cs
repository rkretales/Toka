using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Catering;

public sealed class CateringEnquiryTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Packages_a_manager_offers_are_listed_for_guests()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        await CateringApi.PackageAsync(manager, "Listed platters", 38m);

        var packages = await api.CreateClient().GetFromJsonAsync<List<PackageBody>>("/api/catering/packages", Ct);

        var listed = packages!.Single(p => p.Name.En == "Listed platters");
        listed.PricePerGuest.Amount.ShouldBe(38m);
        listed.MinGuests.ShouldBe(10);
    }

    [Fact]
    public async Task An_enquiry_is_recorded_attached_to_the_guest_and_acknowledged()
    {
        var response = await api.CreateApiClient().PostAsJsonAsync("/api/catering/enquiries", CateringApi.Enquiry("2026-11-20", 24, "hana@example.com"), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = await response.Content.ReadFromJsonAsync<CreatedBody>(Ct);
        created!.Reference.ShouldMatch("^TC-[A-Z2-9]{6}$");
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var events = await manager.GetFromJsonAsync<List<EventRow>>("/api/staff/catering", Ct);
        var row = events!.Single(e => e.Reference == created.Reference);
        row.Status.ShouldBe("enquiry");
        row.Guests.ShouldBe(24);
        row.GuestName.ShouldBe("Hana Ito");
        (await manager.GetFromJsonAsync<List<GuestRow>>("/api/staff/guests?search=hana@", Ct))!.ShouldHaveSingleItem();
        api.Emails.SentTo("hana@example.com").ShouldHaveSingleItem().Subject.ShouldContain(created.Reference);
    }

    [Theory]
    [InlineData("2026-11-07", 20, "catering.too_soon")] // 4 days ahead
    [InlineData("2026-11-20", 9, "catering.too_few_guests")]
    public async Task An_enquiry_needs_five_days_notice_and_ten_guests(string date, int guests, string code)
    {
        var response = await api.CreateApiClient().PostAsJsonAsync("/api/catering/enquiries", CateringApi.Enquiry(date, guests, "early@example.com"), Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe(code);
    }

    [Fact]
    public async Task A_package_with_a_higher_minimum_needs_that_many_guests()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var response = await manager.PostAsJsonAsync("/api/staff/catering/packages", new
        {
            name = new { en = "Counter for twelve", ja = "" },
            description = new { en = "Two chefs and a cypress counter.", ja = "" },
            pricePerGuest = 145m,
            vatCategory = "food",
            minGuests = 12,
        }, Ct);
        response.EnsureSuccessStatusCode();
        var package = (await response.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;

        var enquiry = await api.CreateApiClient().PostAsJsonAsync("/api/catering/enquiries", CateringApi.Enquiry("2026-11-20", 10, "counter@example.com", package), Ct);

        enquiry.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await enquiry.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.too_few_guests");
    }

    [Fact]
    public async Task Only_managers_see_catering()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);

        (await host.GetAsync("/api/staff/catering", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private sealed record LocalizedBody(string En, string Ja);

    private sealed record PackageBody(Guid Id, LocalizedBody Name, MoneyBody PricePerGuest, int MinGuests);

    private sealed record CreatedBody(string Reference);

    private sealed record EventRow(Guid Id, string Reference, string Status, int Guests, string GuestName);

    private sealed record GuestRow(Guid Id);

    private sealed record IdBody(Guid Id);
}
