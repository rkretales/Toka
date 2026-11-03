namespace Toka.Api.Features.Sales;

public enum SaleLineKind
{
    Dish,
    SetMenu,
    DeliveryFee,
    MinimumSpend,
    CateringPackage,
    Extra,
}

/// <summary>
/// One sold line, as recorded on a Bill, an Order or a Quote: its own VAT split (ADR 0003) and
/// its Cost Snapshot (ADR 0004). Lines are never repriced or recosted after the sale.
/// </summary>
public sealed class SaleLine
{
    public int Position { get; init; }

    public SaleLineKind Kind { get; init; }

    /// <summary>The Dish, Set Menu or Catering Package sold; null for fees and adjustments.</summary>
    public Guid? ItemId { get; init; }

    /// <summary>The English name at the time of sale, so the record reads correctly after menu changes.</summary>
    public required string Name { get; init; }

    public int Quantity { get; init; }

    public decimal UnitGross { get; init; }

    public decimal Gross { get; init; }

    public decimal Net { get; init; }

    public decimal Vat { get; init; }

    public decimal VatRatePercent { get; init; }

    /// <summary>The ingredient cost of the whole line when sold; null when the item has no Recipe.</summary>
    public decimal? CostSnapshot { get; init; }
}
