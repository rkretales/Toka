using Toka.Api.Features.Bookings;

namespace Toka.UnitTests.Bookings;

public sealed class TableCombinationsTests
{
    private static readonly (Guid Id, int Seats)[] Floor =
        [(Guid.NewGuid(), 2), (Guid.NewGuid(), 2), (Guid.NewGuid(), 4), (Guid.NewGuid(), 6), (Guid.NewGuid(), 6)];

    [Fact]
    public void A_party_of_seven_takes_a_six_and_a_two_rather_than_two_sixes()
    {
        var chosen = TableCombinations.Best(Floor, 7)!;

        chosen.Select(id => Floor.Single(t => t.Id == id).Seats).Order().ShouldBe([2, 6]);
    }

    [Fact]
    public void Fewer_tables_win_when_the_empty_seats_are_equal()
    {
        var chosen = TableCombinations.Best(Floor, 12)!;

        chosen.Count.ShouldBe(2); // two sixes, not a six, a four and a two
    }

    [Fact]
    public void No_combination_means_no_booking()
    {
        TableCombinations.Best([(Guid.NewGuid(), 2), (Guid.NewGuid(), 4)], 7).ShouldBeNull();
    }
}
