using System.Text.RegularExpressions;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Catering;

public sealed partial class QuoteTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_manager_sends_a_quote_the_guest_opens_by_its_manage_link()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var package = await CateringApi.PackageAsync(manager, "Quoted platters", 38m);
        var id = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, "2027-01-20", 20, "quote@example.com", package);

        var response = await manager.PostAsJsonAsync($"/api/staff/catering/{id}/quotes", new
        {
            lines = new object[]
            {
                new { packageId = package, quantity = 20 },
                new { name = "Delivery and set-up", quantity = 1, unitGross = 60m, vatCategory = "delivery-fee" },
            },
            note = "Trays collected the next morning.",
        }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var token = LinkToken(api.Emails.SentTo("quote@example.com")[^1].Body);
        var quote = await api.CreateClient().GetFromJsonAsync<QuoteBody>($"/api/catering/quotes/{token}", Ct);
        quote!.Status.ShouldBe("quoted");
        quote.Version.Number.ShouldBe(1);
        quote.Version.Lines.Select(l => l.Gross.Amount).ShouldBe([760m, 60m]);
        quote.Version.Total.Amount.ShouldBe(820m);
        quote.Deposit.Amount.ShouldBe(246m);
        quote.BalanceDueOn.ShouldBe("2027-01-13");
        quote.CanAccept.ShouldBeTrue();
        var detail = await manager.GetFromJsonAsync<DetailBody>($"/api/staff/catering/{id}", Ct);
        detail!.Versions.ShouldHaveSingleItem().Net.Amount.ShouldBe(752.30m); // 697.25 food + 55.05 delivery, VAT per line
    }

    [Fact]
    public async Task A_new_version_replaces_the_old_one_and_only_it_can_be_accepted()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var package = await CateringApi.PackageAsync(manager, "Revised platters", 40m);
        var id = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, "2027-01-21", 15, "revised@example.com", package);
        await SendQuoteAsync(manager, id, package, 15);

        await SendQuoteAsync(manager, id, package, 12);

        var token = LinkToken(api.Emails.SentTo("revised@example.com")[^1].Body);
        var quote = await api.CreateClient().GetFromJsonAsync<QuoteBody>($"/api/catering/quotes/{token}", Ct);
        quote!.Version.Number.ShouldBe(2);
        quote.Version.Total.Amount.ShouldBe(480m);
        (await manager.GetFromJsonAsync<DetailBody>($"/api/staff/catering/{id}", Ct))!.Versions.Count.ShouldBe(2);
    }

    [Fact]
    public async Task A_quote_expires_fourteen_days_after_it_is_sent()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var package = await CateringApi.PackageAsync(manager, "Expiring platters", 30m);
        var id = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, "2026-12-30", 10, "expiry@example.com", package);
        await SendQuoteAsync(manager, id, package, 10);
        var token = LinkToken(api.Emails.SentTo("expiry@example.com")[^1].Body);

        api.Clock.Advance(TimeSpan.FromDays(14) + TimeSpan.FromMinutes(1));

        var quote = await api.CreateClient().GetFromJsonAsync<QuoteBody>($"/api/catering/quotes/{token}", Ct);
        quote!.Status.ShouldBe("expired");
        quote.CanAccept.ShouldBeFalse();
        var accept = await api.CreateApiClient().PostAsJsonAsync($"/api/catering/quotes/{token}/accept", new { version = 1 }, Ct);
        accept.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await accept.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.quote_expired");
    }

    [Fact]
    public async Task No_quote_goes_out_within_72_hours_of_the_event_and_none_stays_open_past_that_point()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var package = await CateringApi.PackageAsync(manager, "Close platters", 30m);
        var soonDate = api.DaysAhead(10);
        var soon = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, soonDate, 10, "soon@example.com", package);
        var nearDate = api.DaysAhead(6);
        var near = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, nearDate, 10, "near@example.com", package);
        var sentAt = api.Clock.GetUtcNow();
        await SendQuoteAsync(manager, soon, package, 10);

        var quote = await api.CreateClient().GetFromJsonAsync<ExpiryBody>($"/api/catering/quotes/{LinkToken(api.Emails.SentTo("soon@example.com")[^1].Body)}", Ct);
        quote!.Version.ExpiresAt.ShouldBeLessThan(sentAt.AddDays(14)); // capped at 72 hours before the event, ten days out
        api.MoveTo(DateOnly.Parse(nearDate, System.Globalization.CultureInfo.InvariantCulture).AddDays(-3).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), 13);
        manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var late = await manager.PostAsJsonAsync($"/api/staff/catering/{near}/quotes", new { lines = new[] { new { packageId = package, quantity = 10 } }, note = "" }, Ct);
        late.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await late.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.too_late_to_quote");
    }

    [Fact]
    public async Task An_unknown_link_finds_nothing()
    {
        (await api.CreateClient().GetAsync("/api/catering/quotes/not-a-real-token", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private static async Task SendQuoteAsync(HttpClient manager, Guid id, Guid package, int guests) =>
        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/quotes", new { lines = new[] { new { packageId = package, quantity = guests } }, note = "" }, Ct)).EnsureSuccessStatusCode();

    internal static string LinkToken(string body) => LinkPattern().Match(body).Groups[1].Value;

    [GeneratedRegex(@"/catering/quote/([A-Za-z0-9_-]+)")]
    private static partial Regex LinkPattern();

    private sealed record ExpiryVersion(DateTimeOffset ExpiresAt);

    private sealed record ExpiryBody(ExpiryVersion Version);

    private sealed record LineBody(string Name, int Quantity, MoneyBody Gross);

    private sealed record VersionBody(int Number, List<LineBody> Lines, MoneyBody Total);

    private sealed record QuoteBody(string Status, VersionBody Version, MoneyBody Deposit, string BalanceDueOn, bool CanAccept);

    private sealed record VersionRow(int Number, MoneyBody Net);

    private sealed record DetailBody(List<VersionRow> Versions);
}
