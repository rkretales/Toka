using Toka.Api.Features.Bookings;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Reporting;
using Toka.Api.Features.Sales;

namespace Toka.UnitTests.Reporting;

public sealed class DemoHistoryTests
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Amsterdam");
    private static readonly DateTimeOffset Now = new(2026, 11, 3, 17, 30, 0, TimeSpan.Zero); // 18:30 local, a Tuesday

    private static readonly DemoCatalogue Catalogue = new(
        [
            Item("Kaiseki, seasonal", 145m, SaleLineKind.SetMenu, setMenu: SetMenuKind.Kaiseki),
            Item("Short kaiseki", 95m, SaleLineKind.SetMenu, setMenu: SetMenuKind.Kaiseki),
            Item("Omakase", 165m, SaleLineKind.SetMenu, setMenu: SetMenuKind.Omakase),
            Item("Sesame tofu", 9.5m),
            Item("Black cod", 34m),
            Item("Wagyu sirloin", 58m),
            Item("Warabi mochi", 9m),
            Item("Salmon and roe bento", 26m, online: true, dineIn: false),
            Item("Chirashi", 32m, online: true, dineIn: false),
            Item("Nigiri platter", 48m, online: true),
            Item("Junmai daiginjo, glass", 16m, drink: true, alcohol: true),
            Item("Junmai daiginjo, bottle", 98m, drink: true, alcohol: true, online: true),
            Item("Hojicha, pot", 6m, drink: true),
        ],
        [new DemoPackage(Guid.NewGuid(), "Sushi platters", 38m, 9m, 10), new DemoPackage(Guid.NewGuid(), "Counter pop-up", 145m, 9m, 12)],
        DeliveryRatePercent: 9m,
        FoodRatePercent: 9m);

    private static DemoHistoryData Generate() => DemoHistory.Generate(Catalogue, (_, _) => 4m, Now, Zone, "EUR");

    [Fact]
    public void Six_months_of_history_lands_near_the_planned_volumes()
    {
        var history = Generate();
        var past = history.Bookings.Where(b => b.StartsAt < Now).ToList();

        past.Where(b => b.Status == BookingStatus.Completed).Sum(b => b.PartySize).ShouldBeInRange(8_000, 10_000);
        history.Orders.Count(o => o.SlotStartsAt < Now).ShouldBeInRange(2_200, 2_800);
        history.Guests.Count.ShouldBeInRange(1_000, 1_200);
        history.CateringEvents.Count.ShouldBe(40);
        past.Count(b => b.Status == BookingStatus.NoShow).ShouldBeGreaterThan(0);
        history.Bookings.ShouldContain(b => b.StartsAt > Now && b.Status == BookingStatus.Confirmed); // the floor has something coming
    }

    [Fact]
    public void The_same_seed_gives_the_same_history()
    {
        var first = Generate();
        var second = Generate();

        second.Bills.Sum(b => b.Net).ShouldBe(first.Bills.Sum(b => b.Net));
        second.Orders.Sum(o => o.Net).ShouldBe(first.Orders.Sum(o => o.Net));
        second.Bookings.Select(b => b.Reference).ShouldBe(first.Bookings.Select(b => b.Reference));
    }

    [Fact]
    public void History_respects_the_same_capacity_the_live_system_enforces()
    {
        var history = Generate();

        foreach (var table in history.Assignments.GroupBy(a => a.ResourceId))
        {
            var spans = table.Select(a => (From: a.Occupied.LowerBound, To: a.Occupied.UpperBound)).OrderBy(s => s.From).ToList();
            spans.Zip(spans.Skip(1)).ShouldAllBe(pair => pair.First.To <= pair.Second.From);
        }

        var holding = history.Bookings.Where(b => Booking.Holding.Contains(b.Status) || b.Status == BookingStatus.NoShow);
        holding.Where(b => b.Area == Area.Counter).GroupBy(b => b.StartsAt).ShouldAllBe(seating => seating.Sum(b => b.PartySize) <= CounterSeating.Seats);
        history.Orders.Where(o => Order.Holding.Contains(o.Status)).GroupBy(o => o.SlotStartsAt).ShouldAllBe(slot => slot.Count() <= FulfilmentSlots.OrdersPerSlot);
    }

    [Fact]
    public void Every_completed_visit_has_a_bill_and_every_record_belongs_to_a_guest()
    {
        var history = Generate();
        var completed = history.Bookings.Where(b => b.Status == BookingStatus.Completed).Select(b => b.Id).ToHashSet();

        history.Bills.Select(b => b.BookingId).ToHashSet().SetEquals(completed).ShouldBeTrue();
        var guests = history.Guests.Select(g => g.Id).ToHashSet();
        history.Bookings.Where(b => !b.IsWalkIn).ShouldAllBe(b => b.GuestId != null && guests.Contains(b.GuestId.Value));
        history.Orders.ShouldAllBe(o => o.GuestId != null && guests.Contains(o.GuestId.Value));
        history.CateringEvents.ShouldAllBe(e => e.GuestId != null && guests.Contains(e.GuestId.Value));
        history.Bills.SelectMany(b => b.Lines).ShouldAllBe(l => l.CostSnapshot != null || l.Kind == SaleLineKind.MinimumSpend);
    }

    private static DemoItem Item(string name, decimal gross, SaleLineKind kind = SaleLineKind.Dish, SetMenuKind? setMenu = null, bool drink = false, bool alcohol = false, bool online = false, bool dineIn = true) =>
        new(Guid.NewGuid(), kind, name, gross, alcohol ? 21m : 9m, drink, alcohol, dineIn, online, setMenu);
}
