using Toka.Api.Features.Catering;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Sales;

namespace Toka.Api.Features.Reporting;

/// <summary>One sold line, as reports need it: what it was, how many, net, and its Cost Snapshot.</summary>
public sealed record LineFact(Guid? ItemId, string Name, SaleLineKind Kind, int Quantity, decimal Net, decimal? Cost);

/// <summary>A closed Bill: the visit's restaurant-local day and hour, its Service, Covers and net total.</summary>
public sealed record VisitFact(DateOnly Day, int Hour, string Service, int Covers, decimal Net, Guid? GuestId, IReadOnlyList<LineFact> Lines);

/// <summary>A paid Order, by its slot's local day and hour.</summary>
public sealed record OrderFact(DateOnly Day, int Hour, FulfilmentMethod Method, decimal Net, Guid? GuestId, IReadOnlyList<LineFact> Lines);

/// <summary>A Booking that was due to arrive (its time has passed and it was not cancelled), and whether it was a No-show.</summary>
public sealed record BookingDue(DateOnly Day, bool NoShow);

/// <summary>A Catering Event by its event date: its stage, the latest Quote Version's net and lines, and how far it got.</summary>
public sealed record CateringFact(DateOnly EventDate, CateringStatus Status, decimal LatestNet, bool Quoted, bool Confirmed, Guid? GuestId, IReadOnlyList<LineFact>? Lines = null);

public sealed record ReportFacts(IReadOnlyList<VisitFact> Visits, IReadOnlyList<OrderFact> Orders, IReadOnlyList<BookingDue> BookingsDue, IReadOnlyList<CateringFact> Catering);

public sealed record ChannelRevenue(decimal DineIn, decimal Delivery, decimal Takeaway, decimal Catering);

public sealed record DayRevenue(DateOnly Date, decimal DineIn, decimal Delivery, decimal Takeaway, decimal Catering)
{
    public decimal Total => DineIn + Delivery + Takeaway + Catering;
}

public sealed record ServiceRevenue(string Service, decimal Net);

public sealed record TopDish(Guid? ItemId, string Name, int Quantity, decimal Net);

public sealed record HourCell(DayOfWeek Weekday, int Hour, int Covers, int Orders);

public sealed record PipelineStage(CateringStatus Status, int Events, decimal Value);

public sealed record OverviewFigures(
    DateOnly From,
    DateOnly To,
    decimal NetRevenue,
    ChannelRevenue ByChannel,
    IReadOnlyList<DayRevenue> ByDay,
    IReadOnlyList<ServiceRevenue> ByService,
    int Covers,
    decimal? SpendPerCover,
    decimal? AverageOrderValue,
    decimal? FoodCostPercent,
    decimal? NoShowRate,
    decimal? RepeatGuestRate,
    IReadOnlyList<TopDish> TopByQuantity,
    IReadOnlyList<TopDish> TopByRevenue,
    IReadOnlyList<HourCell> BusiestHours,
    IReadOnlyList<PipelineStage> Pipeline,
    decimal? QuoteConversionRate);

/// <summary>
/// The Overview (R44, R45) as arithmetic on facts. Net figures throughout. A Catering Event earns
/// revenue on its date once Delivered. A visit is a dine-in Bill, so a repeat guest came to eat at
/// least twice. The catering pipeline is every event from the period's start onward, upcoming ones
/// included, since that is what the pipeline is for. A rate with nothing to divide by is null.
/// </summary>
public static class OverviewReport
{
    public const int TopDishes = 10;

    private static readonly CateringStatus[] Earned = [CateringStatus.Delivered, CateringStatus.Completed];

    public static (DateOnly From, DateOnly To) PreviousPeriod(DateOnly from, DateOnly to)
    {
        var days = to.DayNumber - from.DayNumber + 1;
        return (from.AddDays(-days), from.AddDays(-1));
    }

    public static OverviewFigures Compute(ReportFacts facts, DateOnly from, DateOnly to)
    {
        bool In(DateOnly day) => day >= from && day <= to;
        var visits = facts.Visits.Where(v => In(v.Day)).ToList();
        var orders = facts.Orders.Where(o => In(o.Day)).ToList();
        var earned = facts.Catering.Where(c => In(c.EventDate) && Earned.Contains(c.Status)).ToList();
        var pipeline = facts.Catering.Where(c => c.EventDate >= from).ToList();
        var due = facts.BookingsDue.Where(b => In(b.Day)).ToList();

        var byDay = Enumerable.Range(0, to.DayNumber - from.DayNumber + 1).Select(from.AddDays).Select(day => new DayRevenue(
            day,
            DineIn: visits.Where(v => v.Day == day).Sum(v => v.Net),
            Delivery: orders.Where(o => o.Day == day && o.Method == FulfilmentMethod.Delivery).Sum(o => o.Net),
            Takeaway: orders.Where(o => o.Day == day && o.Method == FulfilmentMethod.Takeaway).Sum(o => o.Net),
            Catering: earned.Where(c => c.EventDate == day).Sum(c => c.LatestNet))).ToList();
        var channels = new ChannelRevenue(byDay.Sum(d => d.DineIn), byDay.Sum(d => d.Delivery), byDay.Sum(d => d.Takeaway), byDay.Sum(d => d.Catering));

        var covers = visits.Sum(v => v.Covers);
        var dishLines = visits.SelectMany(v => v.Lines).Concat(orders.SelectMany(o => o.Lines)).ToList();
        var costed = dishLines.Concat(earned.SelectMany(c => c.Lines ?? [])).Where(l => l.Cost is not null).ToList();
        var dishes = dishLines.Where(l => l.Kind is SaleLineKind.Dish or SaleLineKind.SetMenu)
            .GroupBy(l => (l.ItemId, l.Name))
            .Select(g => new TopDish(g.Key.ItemId, g.Key.Name, g.Sum(l => l.Quantity), g.Sum(l => l.Net)))
            .ToList();
        var visitsPerGuest = visits.Where(v => v.GuestId is not null).GroupBy(v => v.GuestId).Select(g => g.Count()).ToList();
        var quoted = pipeline.Where(c => c.Quoted).ToList();

        return new OverviewFigures(
            From: from,
            To: to,
            NetRevenue: channels.DineIn + channels.Delivery + channels.Takeaway + channels.Catering,
            ByChannel: channels,
            ByDay: byDay,
            ByService: [.. visits.GroupBy(v => v.Service).OrderBy(g => g.Key, StringComparer.Ordinal).Select(g => new ServiceRevenue(g.Key, g.Sum(v => v.Net)))],
            Covers: covers,
            SpendPerCover: Ratio(channels.DineIn, covers),
            AverageOrderValue: Ratio(orders.Sum(o => o.Net), orders.Count),
            FoodCostPercent: Percent(costed.Sum(l => l.Cost!.Value), costed.Sum(l => l.Net)),
            NoShowRate: Percent(due.Count(b => b.NoShow), due.Count),
            RepeatGuestRate: Percent(visitsPerGuest.Count(n => n >= 2), visitsPerGuest.Count),
            TopByQuantity: [.. dishes.OrderByDescending(d => d.Quantity).ThenBy(d => d.Name, StringComparer.Ordinal).Take(TopDishes)],
            TopByRevenue: [.. dishes.OrderByDescending(d => d.Net).ThenBy(d => d.Name, StringComparer.Ordinal).Take(TopDishes)],
            BusiestHours: [.. visits.Select(v => (Weekday: v.Day.DayOfWeek, v.Hour, Covers: v.Covers, Orders: 0))
                .Concat(orders.Select(o => (Weekday: o.Day.DayOfWeek, o.Hour, Covers: 0, Orders: 1)))
                .GroupBy(x => (x.Weekday, x.Hour))
                .OrderBy(g => g.Key.Weekday).ThenBy(g => g.Key.Hour)
                .Select(g => new HourCell(g.Key.Weekday, g.Key.Hour, g.Sum(x => x.Covers), g.Sum(x => x.Orders)))],
            Pipeline: [.. pipeline.GroupBy(c => c.Status).OrderBy(g => g.Key).Select(g => new PipelineStage(g.Key, g.Count(), g.Sum(c => c.LatestNet)))],
            QuoteConversionRate: Percent(quoted.Count(c => c.Confirmed), quoted.Count));
    }

    private static decimal? Ratio(decimal amount, int count) =>
        count == 0 ? null : Math.Round(amount / count, 2, MidpointRounding.AwayFromZero);

    private static decimal? Percent(decimal part, decimal whole) =>
        whole == 0 ? null : Math.Round(part / whole * 100m, 1, MidpointRounding.AwayFromZero);
}
