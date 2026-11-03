namespace Toka.Api.Features.Bookings;

/// <summary>A part of the restaurant booked under its own capacity rules.</summary>
public enum Area
{
    DiningRoom,
    Counter,
    TatamiRoom,
}

/// <summary>A Service: a named period of the week in which guests are taken (local times).</summary>
public sealed record ServicePeriod(string Name, IReadOnlySet<DayOfWeek> Days, TimeOnly Opens, TimeOnly LastBooking);

/// <summary>A Closure: a whole day (Service null) or one Service on a date when no guests are taken.</summary>
public sealed record Closure(DateOnly Date, string? Service);

/// <summary>A start time that can be booked, with how long it holds its Table, seats or room.</summary>
public sealed record Slot(TimeOnly Start, string Service, TimeSpan Length);

/// <summary>
/// Which start times exist for an Area on a date (R13–R15). Times are restaurant-local; converting
/// to instants is the caller's job, so this stays pure and easy to reason about.
/// </summary>
public sealed class ServiceSchedule(IReadOnlyList<ServicePeriod> services, IReadOnlyList<Closure> closures)
{
    public const string Lunch = "Lunch";
    public const string Dinner = "Dinner";

    /// <summary>The Service a local start time belongs to, for reporting: Lunch ends well before the dinner kitchen opens.</summary>
    public static string ServiceAt(TimeOnly localStart) => localStart < new TimeOnly(16, 0) ? Lunch : Dinner;

    private static readonly TimeSpan Quarter = TimeSpan.FromMinutes(15);
    private static readonly TimeOnly[] CounterSeatings = [new(18, 0), new(20, 45)];

    /// <summary>Tōka's week: lunch Thursday to Sunday, dinner Tuesday to Sunday, closed Monday.</summary>
    public static ServiceSchedule Standard(IReadOnlyList<Closure> closures) => new(
        [
            new ServicePeriod(Lunch, new HashSet<DayOfWeek> { DayOfWeek.Thursday, DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday }, new(12, 0), new(13, 30)),
            new ServicePeriod(Dinner, new HashSet<DayOfWeek> { DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday }, new(18, 0), new(21, 30)),
        ],
        closures);

    public IReadOnlyList<Slot> SlotsOn(DateOnly date, Area area)
    {
        if (closures.Any(c => c.Date == date && c.Service is null))
        {
            return [];
        }

        var slots = new List<Slot>();
        foreach (var service in services.Where(s => s.Days.Contains(date.DayOfWeek)))
        {
            if (closures.Any(c => c.Date == date && c.Service == service.Name))
            {
                continue;
            }

            var length = LengthOf(area, service.Name);
            if (area == Area.Counter)
            {
                // The omakase is served to everyone at once, at fixed Seatings, at dinner only.
                if (service.Name == Dinner)
                {
                    slots.AddRange(CounterSeatings.Select(start => new Slot(start, service.Name, length)));
                }

                continue;
            }

            for (var start = service.Opens; start <= service.LastBooking; start = start.Add(Quarter))
            {
                slots.Add(new Slot(start, service.Name, length));
            }
        }

        return slots;
    }

    public Slot? FindSlot(DateOnly date, TimeOnly start, Area area) => SlotsOn(date, area).FirstOrDefault(s => s.Start == start);

    private static TimeSpan LengthOf(Area area, string service) => area switch
    {
        Area.TatamiRoom => TimeSpan.FromHours(3),
        Area.Counter => TimeSpan.FromHours(2.5),
        _ => service == Lunch ? TimeSpan.FromHours(2) : TimeSpan.FromHours(2.5),
    };
}
