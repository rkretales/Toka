using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Catering;

/// <summary>R40–R43 from acceptance to completion. Each test uses its own event far enough ahead that clock moves in one do not reach another.</summary>
public sealed class CateringEventTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Paying_the_deposit_confirms_the_event_and_the_balance_completes_payment()
    {
        var (token, _) = await QuotedAsync("2027-02-10", 20, 40m, "paid@example.com"); // €800

        await PayAsync((await AcceptAsync(token)).PaymentId);

        var confirmed = await ViewAsync(token);
        confirmed.Status.ShouldBe("confirmed");
        confirmed.DepositPaid.Amount.ShouldBe(240m);
        confirmed.Balance.Amount.ShouldBe(560m);
        api.Emails.SentTo("paid@example.com")[^1].Subject.ShouldContain("confirmed");

        var balance = await api.CreateApiClient().PostAsync($"/api/catering/quotes/{token}/balance", null, Ct);
        var due = await balance.Content.ReadFromJsonAsync<PaymentDue>(Ct);
        due!.Amount.Amount.ShouldBe(560m);
        await PayAsync(due.PaymentId);

        var paid = await ViewAsync(token);
        paid.Status.ShouldBe("balance-paid");
        paid.Balance.Amount.ShouldBe(0m);
    }

    [Fact]
    public async Task A_deposit_asked_for_an_older_version_does_not_confirm_a_newer_one()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var (token, id) = await QuotedAsync("2027-02-11", 20, 40m, "stale@example.com");
        var stale = await AcceptAsync(token);

        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/quotes", new { lines = new[] { new { packageId = await PackageOfAsync(id), quantity = 25 } }, note = "" }, Ct)).EnsureSuccessStatusCode();

        (await api.CreateApiClient().PostAsJsonAsync($"/api/payments/{stale.PaymentId}/approve", new { method = "card" }, Ct)).IsSuccessStatusCode.ShouldBeFalse();
        (await ViewAsync(token)).Status.ShouldBe("quoted");
    }

    [Fact]
    public async Task Changing_the_guest_count_reprices_as_a_new_version_and_keeps_the_deposit()
    {
        var (token, id) = await QuotedAsync("2027-02-12", 20, 40m, "change@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);

        var response = await api.CreateApiClient().PatchAsJsonAsync($"/api/catering/quotes/{token}", new { guests = 30 }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var changed = await ViewAsync(token);
        changed.Version.Number.ShouldBe(2);
        changed.Version.Total.Amount.ShouldBe(1200m);
        changed.DepositPaid.Amount.ShouldBe(240m);
        changed.Balance.Amount.ShouldBe(960m);
        changed.Guests.ShouldBe(30);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        (await manager.GetFromJsonAsync<DetailBody>($"/api/staff/catering/{id}", Ct))!.Versions.Count.ShouldBe(2);
    }

    [Fact]
    public async Task Fewer_guests_after_the_balance_is_paid_refunds_the_difference()
    {
        var (token, _) = await QuotedAsync("2027-02-13", 20, 40m, "fewer@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);
        var due = await (await api.CreateApiClient().PostAsync($"/api/catering/quotes/{token}/balance", null, Ct)).Content.ReadFromJsonAsync<PaymentDue>(Ct);
        await PayAsync(due!.PaymentId);

        (await api.CreateApiClient().PatchAsJsonAsync($"/api/catering/quotes/{token}", new { guests = 15 }, Ct)).EnsureSuccessStatusCode();

        var view = await ViewAsync(token);
        view.Version.Total.Amount.ShouldBe(600m);
        view.Status.ShouldBe("balance-paid");
        (view.DepositPaid.Amount + view.BalancePaid.Amount).ShouldBe(600m); // €200 went back
    }

    [Fact]
    public async Task Cancelling_more_than_fourteen_days_ahead_refunds_the_deposit()
    {
        var (token, _) = await QuotedAsync("2027-02-14", 20, 40m, "early.cancel@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);

        var response = await api.CreateApiClient().DeleteAsync($"/api/catering/quotes/{token}", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<CancelBody>(Ct))!.Refunded.Amount.ShouldBe(240m);
        (await ViewAsync(token)).Status.ShouldBe("cancelled");
        api.Emails.SentTo("early.cancel@example.com")[^1].Body.ShouldContain("€240.00");
    }

    [Fact]
    public async Task Guest_changes_close_72_hours_out_and_a_late_cancellation_forfeits_the_deposit()
    {
        var (token, _) = await QuotedAsync("2026-11-30", 20, 40m, "late@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);
        api.Clock.SetUtcNow(new DateTimeOffset(2026, 11, 27, 12, 0, 0, TimeSpan.Zero)); // event at 12:00 local on the 30th: under 72 hours

        var change = await api.CreateApiClient().PatchAsJsonAsync($"/api/catering/quotes/{token}", new { guests = 25 }, Ct);
        change.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await change.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.too_late_to_change");

        var cancel = await api.CreateApiClient().DeleteAsync($"/api/catering/quotes/{token}", Ct);
        (await cancel.Content.ReadFromJsonAsync<CancelBody>(Ct))!.Refunded.Amount.ShouldBe(0m);
    }

    [Fact]
    public async Task Staff_mark_an_event_delivered_only_once_the_balance_is_paid_then_complete_it()
    {
        var (token, id) = await QuotedAsync("2027-02-16", 20, 40m, "delivered@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);

        var early = await manager.PostAsJsonAsync($"/api/staff/catering/{id}/status", new { status = "delivered" }, Ct);
        early.StatusCode.ShouldBe(HttpStatusCode.Conflict);

        var due = await (await api.CreateApiClient().PostAsync($"/api/catering/quotes/{token}/balance", null, Ct)).Content.ReadFromJsonAsync<PaymentDue>(Ct);
        await PayAsync(due!.PaymentId);
        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/status", new { status = "delivered" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/status", new { status = "completed" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await ViewAsync(token)).Status.ShouldBe("completed");
    }

    private async Task<(string Token, Guid Id)> QuotedAsync(string date, int guests, decimal price, string email)
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var package = await CateringApi.PackageAsync(manager, $"Package for {email}", price);
        var id = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, date, guests, email, package);
        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/quotes", new { lines = new[] { new { packageId = package, quantity = guests } }, note = "" }, Ct)).EnsureSuccessStatusCode();
        return (QuoteTests.LinkToken(api.Emails.SentTo(email)[^1].Body), id);
    }

    private async Task<Guid> PackageOfAsync(Guid id)
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        return (await manager.GetFromJsonAsync<DetailBody>($"/api/staff/catering/{id}", Ct))!.PackageId!.Value;
    }

    private async Task<PaymentDue> AcceptAsync(string token)
    {
        var response = await api.CreateApiClient().PostAsync($"/api/catering/quotes/{token}/accept", null, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PaymentDue>(Ct))!;
    }

    private async Task PayAsync(Guid paymentId) =>
        (await api.CreateApiClient().PostAsJsonAsync($"/api/payments/{paymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();

    private async Task<QuoteBody> ViewAsync(string token) => (await api.CreateClient().GetFromJsonAsync<QuoteBody>($"/api/catering/quotes/{token}", Ct))!;

    private sealed record PaymentDue(Guid PaymentId, MoneyBody Amount);

    private sealed record VersionBody(int Number, MoneyBody Total);

    private sealed record QuoteBody(string Status, int Guests, VersionBody Version, MoneyBody DepositPaid, MoneyBody BalancePaid, MoneyBody Balance);

    private sealed record VersionRow(int Number);

    private sealed record DetailBody(Guid? PackageId, List<VersionRow> Versions);

    private sealed record CancelBody(MoneyBody Refunded);
}
