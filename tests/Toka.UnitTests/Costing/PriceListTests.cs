using Toka.Api.Features.Costing;

namespace Toka.UnitTests.Costing;

public sealed class PriceListTests
{
    [Fact]
    public void Quoted_names_may_contain_commas()
    {
        var parsed = PriceList.Parse("name,price_per_unit,effective_from\n\"Sea bream, whole\",18.50,2026-11-01\n");

        parsed.Entries.ShouldHaveSingleItem().ShouldBe(new PriceList.Entry(2, "Sea bream, whole", 18.50m, new DateOnly(2026, 11, 1)));
        parsed.Invalid.ShouldBeEmpty();
    }

    [Fact]
    public void Bad_lines_are_reported_by_line_number_and_good_lines_still_count()
    {
        var parsed = PriceList.Parse("name,price_per_unit,effective_from\r\nRice,4.40,2026-11-01\r\nRice,4.40\r\nRice,4.40,01/11/2026\r\n");

        parsed.Entries.Count.ShouldBe(1);
        parsed.Invalid.Select(i => i.Line).ShouldBe([3, 4]);
    }
}
