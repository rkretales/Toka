using Toka.Api.Common;

namespace Toka.UnitTests.Common;

public sealed class VatTests
{
    [Theory]
    [InlineData(12.50, 9, 11.47, 1.03)]
    [InlineData(45.00, 21, 37.19, 7.81)]
    [InlineData(165.00, 9, 151.38, 13.62)]
    [InlineData(9.00, 0, 9.00, 0.00)]
    public void Splitting_a_gross_line_extracts_net_and_vat_that_add_back_to_the_gross(
        decimal gross, decimal ratePercent, decimal expectedNet, decimal expectedVat)
    {
        var line = Vat.Split(Money.Eur(gross), ratePercent);

        line.Net.ShouldBe(Money.Eur(expectedNet));
        line.Vat.ShouldBe(Money.Eur(expectedVat));
        line.Gross.ShouldBe(Money.Eur(gross));
    }

    [Fact]
    public void A_breakdown_groups_lines_by_rate_and_its_totals_reconcile_exactly_with_the_lines()
    {
        var lines = new[]
        {
            Vat.Split(Money.Eur(12.50m), 9),
            Vat.Split(Money.Eur(26.00m), 9),
            Vat.Split(Money.Eur(45.00m), 21),
        };

        var breakdown = VatBreakdown.Of(lines, "EUR");

        breakdown.Rates.Select(r => r.RatePercent).ShouldBe([9m, 21m]);
        var reduced = breakdown.Rates[0];
        reduced.Net.ShouldBe(Money.Eur(11.47m + 23.85m));
        reduced.Vat.ShouldBe(Money.Eur(1.03m + 2.15m));
        breakdown.Gross.ShouldBe(Money.Eur(83.50m));
        breakdown.Net.ShouldBe(Money.Eur(11.47m + 23.85m + 37.19m));
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(100.01)]
    public void Rates_outside_zero_to_one_hundred_percent_are_rejected(decimal ratePercent)
    {
        Should.Throw<ArgumentOutOfRangeException>(() => Vat.Split(Money.Eur(10m), ratePercent));
    }
}
