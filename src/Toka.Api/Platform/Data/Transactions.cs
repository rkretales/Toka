using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Toka.Api.Platform.Data;

public static class Transactions
{
    /// <summary>
    /// Runs work in a transaction that commits when it returns true and rolls back otherwise. Aspire
    /// turns on connection retry, so the whole unit runs through the execution strategy and may be
    /// retried from the start; the work must not depend on tracked state from before it began.
    /// </summary>
    public static Task<bool> InTransactionAsync(this TokaDbContext db, Func<IDbContextTransaction, CancellationToken, Task<bool>> work, CancellationToken ct)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        return strategy.ExecuteAsync(async cancellation =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
            if (await work(transaction, cancellation))
            {
                await transaction.CommitAsync(cancellation);
                return true;
            }

            await transaction.RollbackAsync(cancellation);
            db.ChangeTracker.Clear();
            return false;
        }, ct);
    }
}
