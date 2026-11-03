using Toka.Api.Features.Floor;

namespace Toka.UnitTests.Floor;

public sealed class BillRulesTests
{
    [Fact]
    public void A_bill_below_the_minimum_spend_owes_the_net_shortfall_plus_vat()
    {
        BillRules.MinimumSpendShortfallGross(billNet: 400m, minimumNet: 600m, ratePercent: 9m).ShouldBe(218m);
    }

    [Theory]
    [InlineData(600)]
    [InlineData(812.40)]
    public void A_bill_at_or_above_the_minimum_owes_nothing_more(decimal billNet)
    {
        BillRules.MinimumSpendShortfallGross(billNet, minimumNet: 600m, ratePercent: 9m).ShouldBeNull();
    }
}
