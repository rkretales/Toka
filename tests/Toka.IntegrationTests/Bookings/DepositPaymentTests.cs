using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Bookings;

public sealed class DepositPaymentTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Paying_the_deposit_confirms_the_booking()
    {
        var client = api.CreateApiClient();
        var booking = await client.BookOkAsync("counter", "2026-11-20", "18:00", 2);

        var payment = await client.GetFromJsonAsync<PaymentBody>($"/api/payments/{booking.PaymentId}", Ct);
        payment!.Amount.ShouldBe(new MoneyBody(100m, "EUR"));
        payment.Status.ShouldBe("pending");
        payment.Description.ShouldContain(booking.Reference);
        // What the guest is paying for, so the pay page can say it wherever it is opened from.
        var paidFor = payment.For.ShouldNotBeNull();
        paidFor.ShouldBe(new PaymentForBody(booking.Reference, new DateOnly(2026, 11, 20), "18:00", "counter", 2, null, paidFor.RefundableUntil, paidFor.PayBy));
        // Refunded in full up to 48 hours before the sitting (18:00 Amsterdam is 17:00 UTC in November).
        paidFor.RefundableUntil.ShouldBe(new DateTimeOffset(2026, 11, 18, 17, 0, 0, TimeSpan.Zero));
        // The table is held for 15 minutes while the guest pays, so the pay page can say until when.
        paidFor.PayBy.ShouldBe(api.Clock.GetUtcNow() + TimeSpan.FromMinutes(15));

        (await client.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "card" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var managed = await client.GetFromJsonAsync<ManagedBody>($"/api/bookings/manage/{booking.ManageToken}", Ct);
        managed!.Status.ShouldBe("confirmed");
        managed.DepositPaid.Amount.ShouldBe(100m);
    }

    [Fact]
    public async Task A_declined_payment_can_be_tried_again_within_the_hold()
    {
        var client = api.CreateApiClient();
        var booking = await client.BookOkAsync("tatami-room", "2026-11-20", "19:00", 4);

        (await client.PostAsync($"/api/payments/{booking.PaymentId}/decline", null, Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.GetFromJsonAsync<ManagedBody>($"/api/bookings/manage/{booking.ManageToken}", Ct))!.Status.ShouldBe("pending-payment");

        (await client.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "pay-by-bank" }, Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.GetFromJsonAsync<ManagedBody>($"/api/bookings/manage/{booking.ManageToken}", Ct))!.Status.ShouldBe("confirmed");
    }

    [Fact]
    public async Task An_unpaid_booking_lapses_after_fifteen_minutes_and_frees_its_seats()
    {
        var client = api.CreateApiClient();
        var booking = await client.BookOkAsync("counter", "2026-11-21", "20:45", 4);
        (await SeatsLeftAsync("2026-11-21", "20:45")).ShouldBe(4);

        api.Clock.Advance(TimeSpan.FromMinutes(16));

        (await SeatsLeftAsync("2026-11-21", "20:45")).ShouldBe(8); // an overdue hold stops counting at once
        await WaitUntilAsync(async () => (await client.GetFromJsonAsync<ManagedBody>($"/api/bookings/manage/{booking.ManageToken}", Ct))!.Status == "lapsed");
        var late = await client.PostAsJsonAsync($"/api/payments/{booking.PaymentId}/approve", new { method = "card" }, Ct);
        late.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await late.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("payment.expired");
    }

    [Fact]
    public async Task A_manage_link_with_an_unknown_token_finds_nothing()
    {
        var response = await api.CreateClient().GetAsync("/api/bookings/manage/not-a-real-token", Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private async Task<int?> SeatsLeftAsync(string date, string time)
    {
        var times = await api.CreateClient().GetFromJsonAsync<List<TimeBody>>($"/api/availability?date={date}&area=counter&partySize=1", Ct);
        return times!.Single(t => t.Time == time).SeatsLeft;
    }

    private static async Task WaitUntilAsync(Func<Task<bool>> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!await condition())
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException("The condition did not become true within 10 seconds.");
            }

            await Task.Delay(100, Ct);
        }
    }

    private sealed record TimeBody(string Time, int? SeatsLeft);

    private sealed record PaymentForBody(string Reference, DateOnly Date, string Time, string? Area, int? PartySize, string? Method, DateTimeOffset? RefundableUntil, DateTimeOffset? PayBy);

    private sealed record PaymentBody(Guid Id, MoneyBody Amount, string Description, string Status, PaymentForBody? For);

    private sealed record ManagedBody(string Reference, string Status, MoneyBody DepositDue, MoneyBody DepositPaid);
}
