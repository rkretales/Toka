using Toka.Api.Common;

namespace Toka.UnitTests.Common;

public sealed class MoneyTests
{
    [Fact]
    public void Amounts_are_kept_to_cents()
    {
        new Money(10.005m, "EUR").Amount.ShouldBe(10.01m);
        new Money(-10.005m, "EUR").Amount.ShouldBe(-10.01m);
    }

    [Fact]
    public void Adding_and_multiplying_stay_in_the_same_currency()
    {
        (Money.Eur(4.50m) + Money.Eur(2.25m)).ShouldBe(Money.Eur(6.75m));
        (Money.Eur(29m) * 12).ShouldBe(Money.Eur(348m));
    }

    [Fact]
    public void Mixing_currencies_is_a_programming_error()
    {
        Should.Throw<InvalidOperationException>(() => Money.Eur(1m) + new Money(1m, "USD"));
    }

    [Fact]
    public void Comparing_amounts_in_different_currencies_is_a_programming_error()
    {
        Should.Throw<InvalidOperationException>(() => Money.Eur(5m) < new Money(1m, "USD"));
        Should.Throw<InvalidOperationException>(() => Money.Eur(1m) < new Money(5m, "USD"));
    }

    [Fact]
    public void Summing_no_amounts_gives_zero_in_the_requested_currency()
    {
        Array.Empty<Money>().Sum("EUR").ShouldBe(Money.Zero("EUR"));
    }
}
