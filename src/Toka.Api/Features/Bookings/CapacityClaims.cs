using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using NpgsqlTypes;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>
/// Claims capacity for a Booking inside the caller's transaction (ADR 0002). Tables and Tatami Rooms
/// are claimed by inserting assignments that the exclusion constraint may refuse; Counter seats are
/// counted while the Seating row is locked.
/// </summary>
public sealed class CapacityClaims(TokaDbContext db, TimeProvider time)
{
    public Task<bool> ClaimAsync(Booking booking, IDbContextTransaction transaction, CancellationToken ct) =>
        booking.Area == Area.Counter ? ClaimCounterSeatsAsync(booking, ct) : ClaimResourcesAsync(booking, transaction, ct);

    /// <summary>Gives back the Tables or Tatami Room a Booking held.</summary>
    public Task ReleaseAsync(Guid bookingId, CancellationToken ct) =>
        db.BookingAssignments.Where(a => a.BookingId == bookingId).ExecuteDeleteAsync(ct);

    /// <summary>Counter: lock the Seating row, then count; concurrent bookings queue behind the lock.</summary>
    private async Task<bool> ClaimCounterSeatsAsync(Booking booking, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO counter_seatings (starts_at) VALUES ({booking.StartsAt}) ON CONFLICT DO NOTHING", ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM counter_seatings WHERE starts_at = {booking.StartsAt} FOR UPDATE", ct);
        var now = time.GetUtcNow();
        var taken = await db.Bookings
            .Where(b => b.Area == Area.Counter && b.StartsAt == booking.StartsAt && b.Id != booking.Id && Booking.Holding.Contains(b.Status))
            .Where(b => b.Status != BookingStatus.PendingPayment || b.PaymentDueBy > now)
            .SumAsync(b => b.PartySize, ct);
        return taken + booking.PartySize <= CounterSeating.Seats;
    }

    /// <summary>
    /// Tables and Tatami Rooms: the smallest that fits first; a savepoint per attempt lets us try the
    /// next when one is taken. A host's large party combines Tables, largest first.
    /// </summary>
    private async Task<bool> ClaimResourcesAsync(Booking booking, IDbContextTransaction transaction, CancellationToken ct)
    {
        var occupied = new NpgsqlRange<DateTime>(booking.StartsAt.UtcDateTime, true, booking.EndsAt.UtcDateTime, false);
        var resources = await db.Resources.AsNoTracking().Where(r => r.Area == booking.Area).ToListAsync(ct);

        foreach (var resource in resources.Where(r => r.Seats >= booking.PartySize).OrderBy(r => r.Seats).ThenBy(r => r.Code))
        {
            if (await TryAssignAsync(booking, resource, occupied, transaction, ct))
            {
                return true;
            }
        }

        return booking.MadeByStaff && booking.Area == Area.DiningRoom && await CombineTablesAsync(booking, resources, occupied, transaction, ct);
    }

    /// <summary>
    /// A host's party larger than any free Table: pick the free Tables that seat it with the fewest
    /// spare seats (then the fewest Tables), and claim them together or not at all.
    /// </summary>
    private async Task<bool> CombineTablesAsync(Booking booking, List<Resource> resources, NpgsqlRange<DateTime> occupied, IDbContextTransaction transaction, CancellationToken ct)
    {
        var (from, to) = (occupied.LowerBound, occupied.UpperBound);
        var busy = await db.BookingAssignments.AsNoTracking()
            .Where(a => a.Occupied.LowerBound < to && a.Occupied.UpperBound > from)
            .Select(a => a.ResourceId)
            .ToListAsync(ct);
        var free = resources.Where(r => !busy.Contains(r.Id)).ToList();
        var best = TableCombinations.Best(free.Select(r => (r.Id, r.Seats)).ToList(), booking.PartySize);
        if (best is null)
        {
            return false;
        }

        await transaction.CreateSavepointAsync("combine", ct);
        var assignments = best.Select(id => new BookingAssignment { BookingId = booking.Id, ResourceId = id, Occupied = occupied }).ToList();
        db.BookingAssignments.AddRange(assignments);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation })
        {
            await transaction.RollbackToSavepointAsync("combine", ct);
            assignments.ForEach(a => db.Entry(a).State = EntityState.Detached);
            return false;
        }
    }

    private async Task<bool> TryAssignAsync(Booking booking, Resource resource, NpgsqlRange<DateTime> occupied, IDbContextTransaction transaction, CancellationToken ct)
    {
        var savepoint = $"assign_{resource.Code}";
        await transaction.CreateSavepointAsync(savepoint, ct);
        var assignment = new BookingAssignment { BookingId = booking.Id, ResourceId = resource.Id, Occupied = occupied };
        db.BookingAssignments.Add(assignment);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation })
        {
            await transaction.RollbackToSavepointAsync(savepoint, ct);
            db.Entry(assignment).State = EntityState.Detached;
            return false;
        }
    }
}
