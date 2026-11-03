using Toka.Api.Features.Bookings;
using Toka.Api.Features.Ordering;

namespace Toka.UnitTests.Ordering;

public sealed class FulfilmentSlotsTests
{
    private static readonly DateOnly Tuesday = new(2026, 11, 10);
    private static readonly DateOnly Monday = new(2026, 11, 9);

    [Fact]
    public void Orders_are_taken_in_quarter_hours_from_17_00_to_21_30_tuesday_to_sunday()
    {
        var slots = FulfilmentSlots.On(Tuesday);

        slots[0].ShouldBe(new TimeOnly(17, 0));
        slots[^1].ShouldBe(new TimeOnly(21, 30));
        slots.Count.ShouldBe(19);
        FulfilmentSlots.On(Monday).ShouldBeEmpty();
    }

    [Theory]
    [InlineData(FulfilmentMethod.Takeaway, 17, 50, 18, 30)] // 17:50 + 30 min → 18:20 → next quarter 18:30
    [InlineData(FulfilmentMethod.Delivery, 17, 50, 18, 45)] // 17:50 + 45 min → 18:35 → 18:45
    [InlineData(FulfilmentMethod.Takeaway, 15, 0, 17, 0)]   // before opening: the first slot
    public void As_soon_as_possible_is_the_first_slot_after_the_kitchen_lead_time(FulfilmentMethod method, int hour, int minute, int expectedHour, int expectedMinute)
    {
        FulfilmentSlots.Earliest(FulfilmentSlots.On(Tuesday), new TimeOnly(hour, minute), method).ShouldBe(new TimeOnly(expectedHour, expectedMinute));
    }

    [Fact]
    public void Nothing_is_possible_after_the_last_slot()
    {
        FulfilmentSlots.Earliest(FulfilmentSlots.On(Tuesday), new TimeOnly(21, 10), FulfilmentMethod.Delivery).ShouldBeNull();
    }

    [Fact]
    public void A_closed_day_or_dinner_takes_no_orders_but_a_lunch_closure_does_not_matter()
    {
        FulfilmentSlots.On(Tuesday, [new Closure(Tuesday, null)]).ShouldBeEmpty();
        FulfilmentSlots.On(Tuesday, [new Closure(Tuesday, ServiceSchedule.Dinner)]).ShouldBeEmpty();
        FulfilmentSlots.On(Tuesday, [new Closure(Tuesday, ServiceSchedule.Lunch)]).Count.ShouldBe(19);
    }
}
