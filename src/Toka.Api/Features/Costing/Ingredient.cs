namespace Toka.Api.Features.Costing;

public enum PurchaseUnit
{
    Kg,
    Litre,
    Piece,
    Bottle,
}

/// <summary>A purchased raw material with a purchase unit, a Yield and a Price History.</summary>
public sealed class Ingredient
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required string Name { get; set; }

    public PurchaseUnit Unit { get; set; }

    /// <summary>The usable share after trimming, for example 45 for a whole sea bream filleted.</summary>
    public decimal YieldPercent { get; set; } = 100m;

    public bool IsArchived { get; set; }
}

/// <summary>One entry in an Ingredient's Price History: a net purchase price per unit from a date on.</summary>
public sealed class IngredientPrice
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid IngredientId { get; init; }

    public DateOnly EffectiveFrom { get; init; }

    public decimal PricePerUnit { get; init; }
}
