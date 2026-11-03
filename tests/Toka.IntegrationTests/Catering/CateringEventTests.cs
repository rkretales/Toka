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
    public async Task A_client_cannot_cancel_once_the_event_has_started_and_the_link_ends_a_week_after()
    {
        var date = api.DaysAhead(20);
        var (token, _) = await QuotedAsync(date, 20, 40m, "after@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);
        api.MoveTo(date, 13); // an hour after the 12:00 start

        (await ViewAsync(token)).CanCancel.ShouldBeFalse();
        (await api.CreateApiClient().DeleteAsync($"/api/catering/quotes/{token}", Ct)).StatusCode.ShouldBe(HttpStatusCode.Conflict);

        api.Clock.Advance(TimeSpan.FromDays(7));
        (await api.CreateClient().GetAsync($"/api/catering/quotes/{token}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Guest_changes_close_72_hours_out_and_a_late_cancellation_forfeits_the_deposit()
    {
        var date = api.DaysAhead(20);
        var (token, _) = await QuotedAsync(date, 20, 40m, "late@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);
        api.MoveTo(DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture).AddDays(-3).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), 13); // 71 hours before the 12:00 start

        var change = await api.CreateApiClient().PatchAsJsonAsync($"/api/catering/quotes/{token}", new { guests = 25 }, Ct);
        change.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await change.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.too_late_to_change");

        var cancel = await api.CreateApiClient().DeleteAsync($"/api/catering/quotes/{token}", Ct);
        (await cancel.Content.ReadFromJsonAsync<CancelBody>(Ct))!.Refunded.Amount.ShouldBe(0m);
    }

    [Fact]
    public async Task When_the_deposit_already_covers_a_smaller_quote_the_event_counts_as_paid()
    {
        var (token, _) = await QuotedAsync("2027-02-17", 100, 40m, "covered@example.com"); // €4,000, deposit €1,200
        await PayAsync((await AcceptAsync(token)).PaymentId);

        (await api.CreateApiClient().PatchAsJsonAsync($"/api/catering/quotes/{token}", new { guests = 25 }, Ct)).EnsureSuccessStatusCode(); // €1,000

        var view = await ViewAsync(token);
        view.Status.ShouldBe("balance-paid");
        view.Balance.Amount.ShouldBe(0m);
        view.DepositPaid.Amount.ShouldBe(1200m); // the Deposit is kept (R41)
    }

    [Fact]
    public async Task A_quote_with_several_packages_changes_guest_count_through_staff_only()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var standard = await CateringApi.PackageAsync(manager, "Standard trays", 40m);
        var vegetarian = await CateringApi.PackageAsync(manager, "Vegetarian trays", 36m);
        var id = await CateringApi.EnquireAsync(api.CreateApiClient(), manager, "2027-02-18", 50, "mixed@example.com", standard);
        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/quotes", new { lines = new[] { new { packageId = standard, quantity = 30 }, new { packageId = vegetarian, quantity = 20 } }, note = "" }, Ct)).EnsureSuccessStatusCode();
        var token = QuoteTests.LinkToken(api.Emails.SentTo("mixed@example.com")[^1].Body);
        await PayAsync((await AcceptAsync(token)).PaymentId);

        (await ViewAsync(token)).CanChangeGuests.ShouldBeFalse();
        var change = await api.CreateApiClient().PatchAsJsonAsync($"/api/catering/quotes/{token}", new { guests = 52 }, Ct);

        change.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await change.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.change_by_staff");
    }

    [Fact]
    public async Task Accepting_names_the_version_the_client_saw()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var (token, id) = await QuotedAsync("2027-02-19", 20, 40m, "seen@example.com");
        (await manager.PostAsJsonAsync($"/api/staff/catering/{id}/quotes", new { lines = new[] { new { packageId = await PackageOfAsync(id), quantity = 22 } }, note = "" }, Ct)).EnsureSuccessStatusCode();

        var stale = await api.CreateApiClient().PostAsJsonAsync($"/api/catering/quotes/{token}/accept", new { version = 1 }, Ct);

        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await stale.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("catering.quote_changed");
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

    [Fact]
    public async Task The_client_is_reminded_of_the_balance_once_and_staff_see_it_overdue()
    {
        var date = api.DaysAhead(25);
        var (token, id) = await QuotedAsync(date, 20, 40m, "remind@example.com");
        await PayAsync((await AcceptAsync(token)).PaymentId);
        var eventDay = DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture);

        api.MoveTo(eventDay.AddDays(-10).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), 10); // three days before the balance is due
        var reminder = await EventuallyAsync(() => api.Emails.SentTo("remind@example.com").LastOrDefault(m => m.Subject.Contains("balance", StringComparison.OrdinalIgnoreCase)));
        reminder.Body.ShouldContain("€560.00");
        api.Clock.Advance(TimeSpan.FromMinutes(5));
        await Task.Delay(200, Ct);
        api.Emails.SentTo("remind@example.com").Count(m => m.Subject.Contains("balance", StringComparison.OrdinalIgnoreCase)).ShouldBe(1);

        api.MoveTo(eventDay.AddDays(-6).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), 10); // the due date has passed
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var rows = await manager.GetFromJsonAsync<List<StaffRow>>("/api/staff/catering", Ct);
        rows!.Single(r => r.Id == id).BalanceOverdue.ShouldBeTrue();
    }

    [Fact]
    public async Task A_balance_already_past_due_gets_no_due_soon_email_but_shows_overdue()
    {
        var (token, id) = await QuotedAsync(api.DaysAhead(6), 20, 40m, "late.balance@example.com"); // the balance was due yesterday
        await PayAsync((await AcceptAsync(token)).PaymentId);

        api.Clock.Advance(TimeSpan.FromMinutes(2)); // a sweep runs
        await Task.Delay(500, Ct);

        api.Emails.SentTo("late.balance@example.com").ShouldNotContain(m => m.Subject.Contains("balance", StringComparison.OrdinalIgnoreCase));
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        (await manager.GetFromJsonAsync<List<StaffRow>>("/api/staff/catering", Ct))!.Single(r => r.Id == id).BalanceOverdue.ShouldBeTrue();
    }

    private static async Task<T> EventuallyAsync<T>(Func<T?> probe)
        where T : class
    {
        for (var attempt = 0; attempt < 50; attempt++)
        {
            if (probe() is { } found)
            {
                return found;
            }

            await Task.Delay(100, Ct);
        }

        throw new ShouldAssertException("Nothing arrived within five seconds.");
    }

    private sealed record StaffRow(Guid Id, bool BalanceOverdue);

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
        var version = (await ViewAsync(token)).Version.Number;
        var response = await api.CreateApiClient().PostAsJsonAsync($"/api/catering/quotes/{token}/accept", new { version }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<PaymentDue>(Ct))!;
    }

    private async Task PayAsync(Guid paymentId) =>
        (await api.CreateApiClient().PostAsJsonAsync($"/api/payments/{paymentId}/approve", new { method = "card" }, Ct)).EnsureSuccessStatusCode();

    private async Task<QuoteBody> ViewAsync(string token) => (await api.CreateClient().GetFromJsonAsync<QuoteBody>($"/api/catering/quotes/{token}", Ct))!;

    private sealed record PaymentDue(Guid PaymentId, MoneyBody Amount);

    private sealed record VersionBody(int Number, MoneyBody Total);

    private sealed record QuoteBody(string Status, int Guests, VersionBody Version, MoneyBody DepositPaid, MoneyBody BalancePaid, MoneyBody Balance, bool CanChangeGuests, bool CanCancel);

    private sealed record VersionRow(int Number);

    private sealed record DetailBody(Guid? PackageId, List<VersionRow> Versions);

    private sealed record CancelBody(MoneyBody Refunded);
}
