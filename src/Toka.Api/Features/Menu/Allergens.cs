namespace Toka.Api.Features.Menu;

/// <summary>The fourteen Allergens EU law requires on every Dish (Regulation 1169/2011, Annex II).</summary>
[Flags]
public enum Allergens
{
    None = 0,
    Gluten = 1 << 0,
    Crustaceans = 1 << 1,
    Eggs = 1 << 2,
    Fish = 1 << 3,
    Peanuts = 1 << 4,
    Soybeans = 1 << 5,
    Milk = 1 << 6,
    Nuts = 1 << 7,
    Celery = 1 << 8,
    Mustard = 1 << 9,
    Sesame = 1 << 10,
    Sulphites = 1 << 11,
    Lupin = 1 << 12,
    Molluscs = 1 << 13,
}

/// <summary>The API spells Allergens and Channels as lowercase codes, for example <c>fish</c> or <c>dine-in</c>.</summary>
public static class MenuCodes
{
    private static readonly Allergens[] AllAllergens = [.. Enum.GetValues<Allergens>().Where(a => a != Allergens.None)];

    public static IReadOnlyList<string> ToCodes(this Allergens allergens) =>
        [.. AllAllergens.Where(a => allergens.HasFlag(a)).Select(a => a.ToString().ToLowerInvariant())];

    /// <summary>Parses allergen codes; returns false and the unknown codes if any are not one of the fourteen.</summary>
    public static bool TryParseAllergens(IEnumerable<string> codes, out Allergens allergens, out IReadOnlyList<string> unknown)
    {
        allergens = Allergens.None;
        var bad = new List<string>();
        foreach (var code in codes)
        {
            var match = AllAllergens.FirstOrDefault(a => string.Equals(a.ToString(), code, StringComparison.OrdinalIgnoreCase));
            if (match == Allergens.None)
            {
                bad.Add(code);
            }

            allergens |= match;
        }

        unknown = bad;
        return bad.Count == 0;
    }

    public static IReadOnlyList<string> ToCodes(this Channels channels)
    {
        var codes = new List<string>();
        if (channels.HasFlag(Channels.DineIn))
        {
            codes.Add("dine-in");
        }

        if (channels.HasFlag(Channels.Online))
        {
            codes.Add("online");
        }

        return codes;
    }

    public static bool TryParseChannels(IEnumerable<string> codes, out Channels channels)
    {
        channels = Channels.None;
        foreach (var code in codes)
        {
            switch (code)
            {
                case "dine-in":
                    channels |= Channels.DineIn;
                    break;
                case "online":
                    channels |= Channels.Online;
                    break;
                default:
                    return false;
            }
        }

        return true;
    }
}
