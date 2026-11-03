namespace Toka.Api.Features.Bookings;

public enum TransitionProblem
{
    NotAllowed,
    TooEarlyForNoShow,
}

/// <summary>
/// How a Booking moves through the evening (R21, R22). Payment, cancellation and lapse have their
/// own paths; this covers what hosts record on the floor.
/// </summary>
public static class BookingTransitions
{
    public static readonly TimeSpan NoShowGrace = TimeSpan.FromMinutes(30);

    private static readonly Dictionary<BookingStatus, BookingStatus[]> Allowed = new()
    {
        [BookingStatus.Confirmed] = [BookingStatus.Arrived, BookingStatus.Seated, BookingStatus.NoShow],
        [BookingStatus.Arrived] = [BookingStatus.Seated],
        [BookingStatus.Seated] = [BookingStatus.Completed],
    };

    public static TransitionProblem? Check(BookingStatus from, BookingStatus to, DateTimeOffset startsAt, DateTimeOffset now)
    {
        if (!Allowed.TryGetValue(from, out var next) || !next.Contains(to))
        {
            return TransitionProblem.NotAllowed;
        }

        return to == BookingStatus.NoShow && now < startsAt + NoShowGrace ? TransitionProblem.TooEarlyForNoShow : null;
    }
}
