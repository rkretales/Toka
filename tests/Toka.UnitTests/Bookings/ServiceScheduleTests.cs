using Toka.Api.Features.Bookings;

namespace Toka.UnitTests.Bookings;

public sealed class ServiceScheduleTests
{
    // 2026-11-03 is a Tuesday: dinner only. 2026-11-05 is a Thursday: lunch and dinner.
    private static readonly DateOnly Tuesday = new(2026, 11, 3);
    private static readonly DateOnly Thursday = new(2026, 11, 5);
    private static readonly DateOnly Monday = new(2026, 11, 2);

    private static readonly ServiceSchedule Schedule = ServiceSchedule.Standard([]);

    [Fact]
    public void The_dining_room_takes_bookings_every_quarter_hour_until_the_last_booking_time()
    {
        var slots = Schedule.SlotsOn(Tuesday, Area.DiningRoom);

        slots[0].Start.ShouldBe(new TimeOnly(18, 0));
        slots[^1].Start.ShouldBe(new TimeOnly(21, 30));
        slots.Count.ShouldBe(15);
        slots.ShouldAllBe(s => s.Service == "Dinner" && s.Length == TimeSpan.FromHours(2.5));
    }

    [Fact]
    public void Lunch_tables_are_held_for_two_hours_and_lunch_runs_thursday_to_sunday()
    {
        var lunch = Schedule.SlotsOn(Thursday, Area.DiningRoom).Where(s => s.Service == "Lunch").ToList();

        lunch.First().Start.ShouldBe(new TimeOnly(12, 0));
        lunch.Last().Start.ShouldBe(new TimeOnly(13, 30));
        lunch.ShouldAllBe(s => s.Length == TimeSpan.FromHours(2));
        Schedule.SlotsOn(Tuesday, Area.DiningRoom).ShouldNotContain(s => s.Service == "Lunch");
    }

    [Fact]
    public void The_counter_has_two_fixed_seatings_on_dinner_days_only()
    {
        Schedule.SlotsOn(Thursday, Area.Counter).Select(s => s.Start).ShouldBe([new TimeOnly(18, 0), new TimeOnly(20, 45)]);
        Schedule.SlotsOn(Thursday, Area.Counter).ShouldAllBe(s => s.Length == TimeSpan.FromHours(2.5));
    }

    [Fact]
    public void Tatami_rooms_are_booked_for_three_hours()
    {
        Schedule.SlotsOn(Tuesday, Area.TatamiRoom).ShouldAllBe(s => s.Length == TimeSpan.FromHours(3));
    }

    [Fact]
    public void Mondays_are_closed()
    {
        Schedule.SlotsOn(Monday, Area.DiningRoom).ShouldBeEmpty();
        Schedule.SlotsOn(Monday, Area.Counter).ShouldBeEmpty();
    }

    [Fact]
    public void A_closure_removes_a_whole_day_or_one_service()
    {
        var schedule = ServiceSchedule.Standard([new Closure(Thursday, Service: "Lunch"), new Closure(Tuesday, Service: null)]);

        schedule.SlotsOn(Tuesday, Area.DiningRoom).ShouldBeEmpty();
        schedule.SlotsOn(Thursday, Area.DiningRoom).ShouldAllBe(s => s.Service == "Dinner");
    }

    [Fact]
    public void Only_listed_start_times_can_be_booked()
    {
        Schedule.FindSlot(Tuesday, new TimeOnly(19, 15), Area.DiningRoom).ShouldNotBeNull();
        Schedule.FindSlot(Tuesday, new TimeOnly(19, 10), Area.DiningRoom).ShouldBeNull();
        Schedule.FindSlot(Tuesday, new TimeOnly(19, 0), Area.Counter).ShouldBeNull();
    }
}
