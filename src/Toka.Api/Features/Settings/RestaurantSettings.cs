namespace Toka.Api.Features.Settings;

/// <summary>
/// The rules that differ between countries, held as data (ADR 0005). There is exactly one row.
/// </summary>
public sealed class RestaurantSettings
{
    public const int SingletonId = 1;

    public int Id { get; init; } = SingletonId;

    public required string Name { get; set; }

    /// <summary>ISO 4217 code; every amount the restaurant records is in this currency.</summary>
    public required string Currency { get; set; }

    /// <summary>IANA time zone in which Services, Bookings and reports are expressed.</summary>
    public required string TimeZone { get; set; }

    /// <summary>Where the restaurant stands; Delivery Zones are distances from here (R33).</summary>
    public double Latitude { get; set; }

    public double Longitude { get; set; }

    /// <summary>Default Target Food Cost % for food Dishes and Set Menus (R11).</summary>
    public decimal FoodTargetPercent { get; set; } = 30m;

    /// <summary>Default Target Food Cost % for Drinks (R11).</summary>
    public decimal DrinkTargetPercent { get; set; } = 25m;

    public decimal TargetFoodCostPercentFor(Menu.MenuKind kind) => kind == Menu.MenuKind.Drink ? DrinkTargetPercent : FoodTargetPercent;
}

/// <summary>A VAT Category: a class of goods with one VAT rate, such as Food or Alcohol.</summary>
public sealed class VatCategory
{
    public const string Food = "food";
    public const string SoftDrink = "soft-drink";
    public const string Alcohol = "alcohol";
    public const string DeliveryFee = "delivery-fee";

    public required string Code { get; init; }

    public required string Name { get; set; }

    public decimal RatePercent { get; set; }
}
