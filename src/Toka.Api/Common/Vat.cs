namespace Toka.Api.Common;

/// <summary>One sold line's Gross Price split into Net and VAT at a rate (R1, ADR 0003).</summary>
public sealed record VatLine(Money Net, Money Vat, Money Gross, decimal RatePercent);

public static class Vat
{
    /// <summary>
    /// Extracts VAT from a VAT-inclusive price: net is rounded to cents and VAT is the remainder,
    /// so net + VAT always equals the gross the guest saw.
    /// </summary>
    public static VatLine Split(Money gross, decimal ratePercent)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(ratePercent);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(ratePercent, 100m);

        var net = new Money(gross.Amount / (1 + (ratePercent / 100m)), gross.Currency);
        return new VatLine(net, gross - net, gross, ratePercent);
    }
}

/// <summary>A document's VAT summary. Totals are sums of lines, never recomputed from the total.</summary>
public sealed record VatBreakdown(IReadOnlyList<VatBreakdown.Rate> Rates, Money Net, Money Vat, Money Gross)
{
    public sealed record Rate(decimal RatePercent, Money Net, Money Vat, Money Gross);

    /// <param name="lines">The document's lines.</param>
    /// <param name="currency">The restaurant currency, so a document with no lines still totals to zero.</param>
    public static VatBreakdown Of(IReadOnlyCollection<VatLine> lines, string currency)
    {
        var rates = lines
            .GroupBy(l => l.RatePercent)
            .OrderBy(g => g.Key)
            .Select(g => new Rate(g.Key, g.Select(l => l.Net).Sum(currency), g.Select(l => l.Vat).Sum(currency), g.Select(l => l.Gross).Sum(currency)))
            .ToList();

        return new VatBreakdown(
            rates,
            rates.Select(r => r.Net).Sum(currency),
            rates.Select(r => r.Vat).Sum(currency),
            rates.Select(r => r.Gross).Sum(currency));
    }
}
