using Toka.Api.Features.Bookings;

namespace Toka.UnitTests.Bookings;

public sealed class DepositTests
{
    private static readonly DateTimeOffset Start = new(2026, 11, 20, 18, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(Area.Counter, 2, 100)]
    [InlineData(Area.TatamiRoom, 6, 300)]
    [InlineData(Area.DiningRoom, 4, 0)]
    [InlineData(Area.DiningRoom, 8, 240)]
    public void The_deposit_depends_on_the_area_and_party_size(Area area, int partySize, decimal expected)
    {
        DepositPolicy.For(area, partySize).ShouldBe(expected);
    }

    [Fact]
    public void A_deposit_locks_forty_eight_hours_before_the_booking()
    {
        DepositPolicy.LockFor(Start).ShouldBe(Start.AddHours(-48));
    }

    [Fact]
    public void Cancelling_before_the_lock_refunds_everything_and_after_it_refunds_nothing()
    {
        var lockAt = DepositPolicy.LockFor(Start);

        DepositPolicy.RefundOnCancel(paid: 100m, lockAt, now: lockAt.AddMinutes(-1)).ShouldBe(100m);
        DepositPolicy.RefundOnCancel(paid: 100m, lockAt, now: lockAt).ShouldBe(0m);
    }

    [Fact]
    public void Moving_a_booking_before_the_lock_moves_the_lock_but_after_it_the_deposit_stays_locked()
    {
        var lockAt = DepositPolicy.LockFor(Start);
        var later = Start.AddDays(7);

        DepositPolicy.LockAfterMove(lockAt, newStart: later, now: lockAt.AddDays(-1)).ShouldBe(later.AddHours(-48));
        DepositPolicy.LockAfterMove(lockAt, newStart: later, now: lockAt.AddHours(1)).ShouldBe(lockAt);
    }

    [Fact]
    public void Changing_the_party_size_tops_up_or_refunds_the_difference_until_the_lock()
    {
        var lockAt = DepositPolicy.LockFor(Start);
        var early = lockAt.AddDays(-2);

        DepositPolicy.ChangeForPartySize(Area.Counter, paid: 100m, newPartySize: 3, lockAt, early).ShouldBe(new DepositChange(Due: 50m, Refund: 0m));
        DepositPolicy.ChangeForPartySize(Area.Counter, paid: 150m, newPartySize: 2, lockAt, early).ShouldBe(new DepositChange(Due: 0m, Refund: 50m));
        DepositPolicy.ChangeForPartySize(Area.Counter, paid: 150m, newPartySize: 2, lockAt, lockAt.AddHours(1)).ShouldBe(new DepositChange(Due: 0m, Refund: 0m));
    }
}
