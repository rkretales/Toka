using Toka.Api.Features.Bookings;

namespace Toka.UnitTests.Bookings;

public sealed class BookingTransitionsTests
{
    private static readonly DateTimeOffset Start = new(2026, 11, 10, 18, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(BookingStatus.Confirmed, BookingStatus.Arrived)]
    [InlineData(BookingStatus.Confirmed, BookingStatus.Seated)]
    [InlineData(BookingStatus.Arrived, BookingStatus.Seated)]
    [InlineData(BookingStatus.Seated, BookingStatus.Completed)]
    public void The_evening_moves_a_booking_forward(BookingStatus from, BookingStatus to)
    {
        BookingTransitions.Check(from, to, Start, now: Start).ShouldBeNull();
    }

    [Theory]
    [InlineData(BookingStatus.PendingPayment, BookingStatus.Arrived)]
    [InlineData(BookingStatus.Cancelled, BookingStatus.Seated)]
    [InlineData(BookingStatus.Completed, BookingStatus.Seated)]
    [InlineData(BookingStatus.Confirmed, BookingStatus.Completed)]
    [InlineData(BookingStatus.Seated, BookingStatus.Arrived)]
    public void Bookings_do_not_jump_or_go_backwards(BookingStatus from, BookingStatus to)
    {
        BookingTransitions.Check(from, to, Start, now: Start).ShouldBe(TransitionProblem.NotAllowed);
    }

    [Fact]
    public void A_no_show_can_only_be_recorded_thirty_minutes_after_the_start()
    {
        BookingTransitions.Check(BookingStatus.Confirmed, BookingStatus.NoShow, Start, now: Start.AddMinutes(29)).ShouldBe(TransitionProblem.TooEarlyForNoShow);
        BookingTransitions.Check(BookingStatus.Confirmed, BookingStatus.NoShow, Start, now: Start.AddMinutes(30)).ShouldBeNull();
    }

    [Fact]
    public void A_guest_who_has_arrived_is_not_a_no_show()
    {
        BookingTransitions.Check(BookingStatus.Arrived, BookingStatus.NoShow, Start, now: Start.AddHours(1)).ShouldBe(TransitionProblem.NotAllowed);
    }
}
