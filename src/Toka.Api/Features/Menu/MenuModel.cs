namespace Toka.Api.Features.Menu;

/// <summary>Text the guest site shows in English and Japanese.</summary>
public sealed record LocalizedText(string En, string Ja)
{
    public static readonly LocalizedText Empty = new("", "");
}

public enum MenuKind
{
    Food,
    Drink,
}

/// <summary>A heading on the menu (Sashimi, Grill, Sake) that groups Dishes.</summary>
public sealed class MenuSection
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required LocalizedText Name { get; set; }

    public MenuKind Kind { get; set; }

    public int SortOrder { get; set; }
}

/// <summary>A single item a guest can order, with a Gross Price, VAT Category and Allergens.</summary>
public sealed class Dish
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid SectionId { get; set; }

    public required LocalizedText Name { get; set; }

    public required LocalizedText Description { get; set; }

    /// <summary>VAT-inclusive menu price in the restaurant currency (ADR 0003).</summary>
    public decimal GrossPrice { get; set; }

    public required string VatCategoryCode { get; set; }

    public Allergens Allergens { get; set; }

    public Channels Channels { get; set; }

    public int SortOrder { get; set; }

    /// <summary>Overrides the Menu Section kind's Target Food Cost % for this Dish (R11).</summary>
    public decimal? TargetFoodCostPercent { get; set; }

    /// <summary>The restaurant day on which the kitchen marked this Dish Sold Out; it is back on the next day.</summary>
    public DateOnly? SoldOutOn { get; set; }

    /// <summary>Archived Dishes leave the menu but stay referenced by past sales.</summary>
    public bool IsArchived { get; set; }
}

/// <summary>Where a Dish is sold. Delivery and Takeaway share the online menu.</summary>
[Flags]
public enum Channels
{
    None = 0,
    DineIn = 1,
    Online = 2,
}
