namespace Toka.Api.Common;

/// <summary>
/// An amount in one currency, always held to cents (midpoint away from zero). The restaurant has
/// one currency (ADR 0003); carrying it anyway turns a mixed-currency sum into a loud bug.
/// </summary>
public readonly record struct Money
{
    public Money(decimal amount, string currency)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(currency);
        Amount = Math.Round(amount, 2, MidpointRounding.AwayFromZero);
        Currency = currency;
    }

    public decimal Amount { get; }

    public string Currency { get; }

    public static Money Eur(decimal amount) => new(amount, "EUR");

    public static Money Zero(string currency) => new(0m, currency);

    public static Money operator +(Money left, Money right) => new(left.Amount + right.Amount, SameCurrency(left, right));

    public static Money operator -(Money left, Money right) => new(left.Amount - right.Amount, SameCurrency(left, right));

    public static Money operator *(Money money, decimal factor) => new(money.Amount * factor, money.Currency);

    public static bool operator <(Money left, Money right) => Compare(left, right) < 0;

    public static bool operator >(Money left, Money right) => Compare(left, right) > 0;

    public static bool operator <=(Money left, Money right) => Compare(left, right) <= 0;

    public static bool operator >=(Money left, Money right) => Compare(left, right) >= 0;

    public override string ToString() => $"{Currency} {Amount:0.00}";

    private static int Compare(Money left, Money right)
    {
        SameCurrency(left, right);
        return left.Amount.CompareTo(right.Amount);
    }

    private static string SameCurrency(Money left, Money right) =>
        left.Currency == right.Currency
            ? left.Currency
            : throw new InvalidOperationException($"Cannot combine {left.Currency} with {right.Currency}.");
}

public static class MoneyExtensions
{
    /// <summary>Money as an email shows it: €42.00, or the currency code for others.</summary>
    public static string ToDisplay(this Money money)
    {
        var figure = money.Amount.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
        return money.Currency == "EUR" ? $"€{figure}" : $"{money.Currency} {figure}";
    }

    public static Money Sum(this IEnumerable<Money> amounts, string currency) =>
        amounts.Aggregate(Money.Zero(currency), (total, next) => total + next);
}
