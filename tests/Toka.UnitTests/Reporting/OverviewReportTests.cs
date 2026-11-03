using Toka.Api.Features.Catering;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Reporting;
using Toka.Api.Features.Sales;

namespace Toka.UnitTests.Reporting;

public sealed class OverviewReportTests
{
    private static readonly DateOnly Tuesday = new(2026, 10, 6);
    private static readonly Guid Ana = Guid.NewGuid();
    private static readonly Guid Ben = Guid.NewGuid();
    private static readonly Guid Kaiseki = Guid.NewGuid();
    private static readonly Guid Bento = Guid.NewGuid();

    private static ReportFacts Facts() => new(
        Visits:
        [
            new VisitFact(Tuesday, 19, "Dinner", Covers: 2, Net: 266.06m, Ana, [Line(Kaiseki, "Kaiseki", 2, 266.06m, 80m)]),
            new VisitFact(Tuesday.AddDays(3), 12, "Lunch", Covers: 3, Net: 261.47m, Ben, [Line(Kaiseki, "Kaiseki", 3, 261.47m, null)]),
        ],
        Orders:
        [
            new OrderFact(Tuesday, 18, FulfilmentMethod.Delivery, Net: 47.71m, Ana, [Line(Bento, "Bento", 2, 47.71m, 12m)]),
            new OrderFact(Tuesday.AddDays(1), 19, FulfilmentMethod.Takeaway, Net: 23.85m, Ben, [Line(Bento, "Bento", 1, 23.85m, 6m)]),
        ],
        BookingsDue: [new BookingDue(Tuesday, NoShow: false), new BookingDue(Tuesday, NoShow: true), new BookingDue(Tuesday.AddDays(3), NoShow: false), new BookingDue(Tuesday.AddDays(3), NoShow: false)],
        Catering:
        [
            new CateringFact(Tuesday.AddDays(4), CateringStatus.Completed, LatestNet: 1000m, Quoted: true, Confirmed: true, Ana),
            new CateringFact(Tuesday.AddDays(5), CateringStatus.Expired, LatestNet: 500m, Quoted: true, Confirmed: false, null),
            new CateringFact(Tuesday.AddDays(6), CateringStatus.Enquiry, LatestNet: 0m, Quoted: false, Confirmed: false, null),
        ]);

    private static LineFact Line(Guid id, string name, int quantity, decimal net, decimal? cost) => new(id, name, SaleLineKind.Dish, quantity, net, cost);

    [Fact]
    public void Revenue_is_net_by_channel_and_service_and_counts_catering_once_delivered()
    {
        var report = OverviewReport.Compute(Facts(), Tuesday, Tuesday.AddDays(6));

        report.NetRevenue.ShouldBe(266.06m + 261.47m + 47.71m + 23.85m + 1000m);
        report.ByChannel.ShouldBe(new ChannelRevenue(DineIn: 527.53m, Delivery: 47.71m, Takeaway: 23.85m, Catering: 1000m));
        report.ByService.ShouldBe([new ServiceRevenue("Dinner", 266.06m), new ServiceRevenue("Lunch", 261.47m)]);
        report.ByDay.Single(d => d.Date == Tuesday).Total.ShouldBe(266.06m + 47.71m);
        report.ByDay.Count.ShouldBe(7); // every day of the period, quiet ones as zero
    }

    [Fact]
    public void Covers_spend_order_value_and_food_cost_follow_r45()
    {
        var report = OverviewReport.Compute(Facts(), Tuesday, Tuesday.AddDays(6));

        report.Covers.ShouldBe(5);
        report.SpendPerCover.ShouldBe(105.51m); // 527.53 ÷ 5
        report.AverageOrderValue.ShouldBe(35.78m); // (47.71 + 23.85) ÷ 2
        report.FoodCostPercent.ShouldBe(29.0m); // (80 + 12 + 6) ÷ (266.06 + 47.71 + 23.85): uncosted lines are left out
        report.NoShowRate.ShouldBe(25.0m);
    }

    [Fact]
    public void A_repeat_guest_came_to_eat_twice_or_more_in_the_period()
    {
        var facts = Facts() with
        {
            Visits = [.. Facts().Visits, new VisitFact(Tuesday.AddDays(5), 20, "Dinner", 2, 120m, Ana, [])],
        };

        OverviewReport.Compute(facts, Tuesday, Tuesday.AddDays(6)).RepeatGuestRate.ShouldBe(50m); // Ana dined twice, Ben once
        OverviewReport.Compute(Facts(), Tuesday, Tuesday.AddDays(6)).RepeatGuestRate.ShouldBe(0m); // orders and catering are not visits
    }

    [Fact]
    public void The_pipeline_includes_events_still_ahead_of_the_period()
    {
        var facts = Facts() with { Catering = [.. Facts().Catering, new CateringFact(Tuesday.AddDays(40), CateringStatus.Confirmed, 2400m, true, true, Ben)] };

        var report = OverviewReport.Compute(facts, Tuesday, Tuesday.AddDays(6));

        report.Pipeline.Single(p => p.Status == CateringStatus.Confirmed).Value.ShouldBe(2400m);
        report.ByChannel.Catering.ShouldBe(1000m); // revenue only once delivered, in the period
        report.QuoteConversionRate.ShouldBe(66.7m); // two of three quoted events confirmed
    }

    [Fact]
    public void Delivered_catering_lines_count_towards_food_cost()
    {
        var facts = Facts() with
        {
            Catering = [new CateringFact(Tuesday.AddDays(4), CateringStatus.Completed, 1000m, true, true, Ana, [Line(Guid.NewGuid(), "Sushi platters", 25, 1000m, 300m)])],
        };

        OverviewReport.Compute(facts, Tuesday, Tuesday.AddDays(6)).FoodCostPercent.ShouldBe(29.8m); // (98 + 300) ÷ (337.62 + 1000)
    }

    [Fact]
    public void Top_dishes_heatmap_and_catering_pipeline()
    {
        var report = OverviewReport.Compute(Facts(), Tuesday, Tuesday.AddDays(6));

        report.TopByQuantity[0].ShouldBe(new TopDish(Kaiseki, "Kaiseki", 5, 527.53m));
        report.TopByRevenue[0].Name.ShouldBe("Kaiseki");
        report.BusiestHours.Single(h => h.Weekday == DayOfWeek.Tuesday && h.Hour == 19).Covers.ShouldBe(2);
        report.BusiestHours.Single(h => h.Weekday == DayOfWeek.Tuesday && h.Hour == 18).Orders.ShouldBe(1);
        report.Pipeline.Single(p => p.Status == CateringStatus.Expired).Value.ShouldBe(500m);
        report.QuoteConversionRate.ShouldBe(50m); // one of the two quoted events confirmed
    }

    [Fact]
    public void Rates_are_null_when_there_is_nothing_to_divide_by()
    {
        var report = OverviewReport.Compute(new ReportFacts([], [], [], []), Tuesday, Tuesday);

        report.SpendPerCover.ShouldBeNull();
        report.NoShowRate.ShouldBeNull();
        report.FoodCostPercent.ShouldBeNull();
        report.QuoteConversionRate.ShouldBeNull();
    }

    [Fact]
    public void The_comparison_period_is_the_same_length_just_before()
    {
        OverviewReport.PreviousPeriod(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 28)).ShouldBe((new DateOnly(2026, 9, 3), new DateOnly(2026, 9, 30)));
    }
}
