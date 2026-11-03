using Toka.Api.Features.Bookings;
using Toka.Api.Features.Menu;

namespace Toka.UnitTests.Bookings;

public sealed class BookingRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 3, 9, 0, 0, TimeSpan.Zero);

    private static BookingRequestFacts Online(Area area, int partySize, double hoursAhead, Allergens allergies = Allergens.None) =>
        new(area, partySize, Now.AddHours(hoursAhead), allergies, ByStaff: false);

    [Fact]
    public void An_ordinary_online_booking_is_allowed()
    {
        BookingRules.Check(Online(Area.DiningRoom, 4, 48), Now).ShouldBeEmpty();
    }

    [Fact]
    public void Online_bookings_close_two_hours_before_the_start_but_hosts_can_still_book()
    {
        BookingRules.Check(Online(Area.DiningRoom, 2, 1.5), Now).ShouldBe([BookingRule.TooLate]);
        BookingRules.Check(Online(Area.DiningRoom, 2, 1.5) with { ByStaff = true }, Now).ShouldBeEmpty();
    }

    [Fact]
    public void Bookings_open_sixty_days_ahead()
    {
        BookingRules.Check(Online(Area.DiningRoom, 2, 24 * 61), Now).ShouldBe([BookingRule.TooFarAhead]);
        BookingRules.Check(Online(Area.DiningRoom, 2, 24 * 59), Now).ShouldBeEmpty();
    }

    [Fact]
    public void Nobody_books_in_the_past()
    {
        BookingRules.Check(Online(Area.DiningRoom, 2, -1) with { ByStaff = true }, Now).ShouldBe([BookingRule.InThePast]);
    }

    [Theory]
    [InlineData(Area.DiningRoom, 6, false)]
    [InlineData(Area.DiningRoom, 7, true)]
    [InlineData(Area.Counter, 4, false)]
    [InlineData(Area.Counter, 5, true)]
    [InlineData(Area.TatamiRoom, 3, true)]
    [InlineData(Area.TatamiRoom, 4, false)]
    [InlineData(Area.TatamiRoom, 10, false)]
    [InlineData(Area.TatamiRoom, 11, true)]
    public void Party_sizes_fit_the_area(Area area, int partySize, bool refused)
    {
        BookingRules.Check(Online(area, partySize, 48), Now).Contains(BookingRule.PartySize).ShouldBe(refused);
    }

    [Fact]
    public void Hosts_can_seat_larger_parties_in_the_dining_room_by_combining_tables()
    {
        BookingRules.Check(Online(Area.DiningRoom, 9, 48) with { ByStaff = true }, Now).ShouldBeEmpty();
    }

    [Theory]
    [InlineData(Allergens.Fish)]
    [InlineData(Allergens.Crustaceans)]
    [InlineData(Allergens.Molluscs)]
    public void The_omakase_counter_cannot_be_booked_online_with_a_seafood_allergy(Allergens allergy)
    {
        BookingRules.Check(Online(Area.Counter, 2, 48, allergy | Allergens.Milk), Now).ShouldBe([BookingRule.CounterAllergy]);
        BookingRules.Check(Online(Area.DiningRoom, 2, 48, allergy), Now).ShouldBeEmpty();
    }
}
