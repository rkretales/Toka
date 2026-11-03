using Toka.Api.Features.Catering;

namespace Toka.UnitTests.Catering;

public sealed class CateringRulesTests
{
    private static readonly DateOnly Today = new(2026, 11, 3);
    private static readonly DateTimeOffset EventStart = new(2026, 12, 1, 11, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(5, 10, null)]
    [InlineData(4, 10, EnquiryRefusal.TooSoon)]
    [InlineData(30, 9, EnquiryRefusal.TooFewGuests)]
    [InlineData(30, 301, EnquiryRefusal.TooManyGuests)]
    public void An_enquiry_needs_five_days_notice_and_at_least_ten_guests(int daysAhead, int guests, EnquiryRefusal? expected)
    {
        CateringRules.CheckEnquiry(Today.AddDays(daysAhead), guests, Today).ShouldBe(expected);
    }

    [Theory]
    [InlineData(1000, 300)]
    [InlineData(1234.55, 370.37)] // 370.365 rounds away from zero
    public void The_deposit_is_thirty_percent_of_the_quote(decimal total, decimal deposit)
    {
        CateringRules.Deposit(total).ShouldBe(deposit);
    }

    [Fact]
    public void The_balance_is_due_seven_days_before_and_a_quote_expires_fourteen_days_after_sending()
    {
        CateringRules.BalanceDueOn(new DateOnly(2026, 12, 1)).ShouldBe(new DateOnly(2026, 11, 24));
        CateringRules.QuoteExpiresAt(EventStart.AddDays(-30), EventStart).ShouldBe(EventStart.AddDays(-16));
        CateringRules.QuoteExpiresAt(EventStart.AddDays(-10), EventStart).ShouldBe(EventStart.AddHours(-72)); // capped where changes close
    }

    [Fact]
    public void Guest_count_changes_close_72_hours_before_the_event()
    {
        CateringRules.CanChangeGuests(EventStart, EventStart.AddHours(-72)).ShouldBeTrue();
        CateringRules.CanChangeGuests(EventStart, EventStart.AddHours(-71)).ShouldBeFalse();
    }

    [Fact]
    public void A_client_can_cancel_until_the_event_starts()
    {
        CateringRules.GuestCanCancel(EventStart, EventStart.AddMinutes(-1)).ShouldBeTrue();
        CateringRules.GuestCanCancel(EventStart, EventStart).ShouldBeFalse();
    }

    [Fact]
    public void Cancelling_more_than_14_days_before_refunds_the_deposit_later_it_is_forfeited()
    {
        CateringRules.CancellationRefund(depositPaid: 300m, balancePaid: 0m, EventStart, EventStart.AddDays(-15)).ShouldBe(300m);
        CateringRules.CancellationRefund(depositPaid: 300m, balancePaid: 0m, EventStart, EventStart.AddDays(-14)).ShouldBe(0m);
        CateringRules.CancellationRefund(depositPaid: 300m, balancePaid: 700m, EventStart, EventStart.AddDays(-3)).ShouldBe(700m);
    }

    [Theory]
    [InlineData(CateringStatus.Enquiry, CateringStatus.Quoted, true)]
    [InlineData(CateringStatus.Quoted, CateringStatus.Confirmed, true)]
    [InlineData(CateringStatus.Quoted, CateringStatus.Expired, true)]
    [InlineData(CateringStatus.Expired, CateringStatus.Quoted, true)] // a fresh Quote Version revives it
    [InlineData(CateringStatus.Confirmed, CateringStatus.BalancePaid, true)]
    [InlineData(CateringStatus.BalancePaid, CateringStatus.Confirmed, true)] // more guests after paying
    [InlineData(CateringStatus.BalancePaid, CateringStatus.Delivered, true)]
    [InlineData(CateringStatus.Delivered, CateringStatus.Completed, true)]
    [InlineData(CateringStatus.Confirmed, CateringStatus.Cancelled, true)]
    [InlineData(CateringStatus.BalancePaid, CateringStatus.Cancelled, true)]
    [InlineData(CateringStatus.Delivered, CateringStatus.Cancelled, false)]
    [InlineData(CateringStatus.Enquiry, CateringStatus.Confirmed, false)]
    [InlineData(CateringStatus.Confirmed, CateringStatus.Delivered, false)] // the Balance comes first
    [InlineData(CateringStatus.Completed, CateringStatus.Cancelled, false)]
    public void Event_status_follows_r43(CateringStatus from, CateringStatus to, bool allowed)
    {
        CateringTransitions.Allowed(from, to).ShouldBe(allowed);
    }
}
