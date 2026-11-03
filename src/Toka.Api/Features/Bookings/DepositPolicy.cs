namespace Toka.Api.Features.Bookings;

/// <summary>What a Party Size change asks of the guest: more Deposit due, or a refund.</summary>
public sealed record DepositChange(decimal Due, decimal Refund);

/// <summary>Deposits (R17), the Cancellation Policy and the Deposit Lock (R19, R20).</summary>
public static class DepositPolicy
{
    public const decimal CounterPerGuest = 50m;
    public const decimal TatamiPerGuest = 50m;
    public const decimal LargePartyPerGuest = 30m;
    public const int LargeParty = 7;

    public static readonly TimeSpan LockBeforeStart = TimeSpan.FromHours(48);

    public static decimal For(Area area, int partySize) => area switch
    {
        Area.Counter => CounterPerGuest * partySize,
        Area.TatamiRoom => TatamiPerGuest * partySize,
        Area.DiningRoom when partySize >= LargeParty => LargePartyPerGuest * partySize,
        _ => 0m,
    };

    public static DateTimeOffset LockFor(DateTimeOffset startsAt) => startsAt - LockBeforeStart;

    public static bool IsLocked(DateTimeOffset lockAt, DateTimeOffset now) => now >= lockAt;

    public static decimal RefundOnCancel(decimal paid, DateTimeOffset lockAt, DateTimeOffset now) => IsLocked(lockAt, now) ? 0m : paid;

    /// <summary>R19: once locked, moving the Booking later does not make the Deposit refundable again.</summary>
    public static DateTimeOffset LockAfterMove(DateTimeOffset currentLock, DateTimeOffset newStart, DateTimeOffset now) =>
        IsLocked(currentLock, now) ? currentLock : LockFor(newStart);

    /// <summary>R20: a larger party pays the difference; a smaller one is refunded it, but only before the lock.</summary>
    public static DepositChange ChangeForPartySize(Area area, decimal paid, int newPartySize, DateTimeOffset lockAt, DateTimeOffset now)
    {
        var required = For(area, newPartySize);
        if (required > paid)
        {
            return new DepositChange(required - paid, 0m);
        }

        return new DepositChange(0m, IsLocked(lockAt, now) ? 0m : paid - required);
    }
}
