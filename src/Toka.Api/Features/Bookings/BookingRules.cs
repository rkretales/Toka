using Toka.Api.Features.Menu;

namespace Toka.Api.Features.Bookings;

/// <summary>A reason a requested Booking cannot be made.</summary>
public enum BookingRule
{
    InThePast,
    TooLate,
    TooFarAhead,
    PartySize,
    CounterAllergy,
}

/// <summary>The facts about a requested Booking that the rules look at.</summary>
public sealed record BookingRequestFacts(Area Area, int PartySize, DateTimeOffset StartsAt, Allergens Allergies, bool ByStaff);

/// <summary>Who may book what, and when (R12–R15). Capacity is checked separately, by the database.</summary>
public static class BookingRules
{
    public static readonly TimeSpan OnlineCutoff = TimeSpan.FromHours(2);

    /// <summary>R15: a Tatami Room Bill must reach this much excluding VAT.</summary>
    public const decimal TatamiMinimumSpendNet = 600m;

    public static readonly TimeSpan BookingWindow = TimeSpan.FromDays(60);

    /// <summary>The omakase is one fixed menu of seafood; these allergies cannot be served at the Counter.</summary>
    public const Allergens CounterCannotServe = Allergens.Fish | Allergens.Crustaceans | Allergens.Molluscs;

    public static IReadOnlyList<BookingRule> Check(BookingRequestFacts facts, DateTimeOffset now)
    {
        var broken = new List<BookingRule>();

        if (facts.StartsAt <= now)
        {
            broken.Add(BookingRule.InThePast);
        }
        else if (!facts.ByStaff && facts.StartsAt - now < OnlineCutoff)
        {
            broken.Add(BookingRule.TooLate);
        }

        if (!facts.ByStaff && facts.StartsAt - now > BookingWindow)
        {
            broken.Add(BookingRule.TooFarAhead);
        }

        if (!PartySizeFits(facts.Area, facts.PartySize, facts.ByStaff))
        {
            broken.Add(BookingRule.PartySize);
        }

        if (facts.Area == Area.Counter && (facts.Allergies & CounterCannotServe) != 0)
        {
            broken.Add(BookingRule.CounterAllergy);
        }

        return broken;
    }

    /// <summary>Online the Dining Room takes 1–6; hosts may seat up to 12 by combining Tables.</summary>
    public static bool PartySizeFits(Area area, int partySize, bool byStaff) => area switch
    {
        Area.DiningRoom => partySize >= 1 && partySize <= (byStaff ? 12 : 6),
        Area.Counter => partySize is >= 1 and <= 4,
        Area.TatamiRoom => partySize is >= 4 and <= 10,
        _ => false,
    };
}
