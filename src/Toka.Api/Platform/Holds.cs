namespace Toka.Api.Platform;

/// <summary>Something held for a few minutes while a guest pays (a Booking, an Order) that must be let go if they do not.</summary>
public interface IExpiringHolds
{
    /// <summary>Releases holds whose payment window has passed; returns how many were released.</summary>
    Task<int> ReleaseOverdueAsync(DateTimeOffset now, CancellationToken ct);
}

/// <summary>Once a minute, on the app's TimeProvider, asks every kind of hold to release what is overdue.</summary>
public sealed partial class HoldSweeper(IServiceScopeFactory scopes, TimeProvider time, ILogger<HoldSweeper> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await using var scope = scopes.CreateAsyncScope();
            foreach (var holds in scope.ServiceProvider.GetServices<IExpiringHolds>())
            {
                try
                {
                    var released = await holds.ReleaseOverdueAsync(time.GetUtcNow(), stoppingToken);
                    if (released > 0)
                    {
                        LogReleased(logger, released, holds.GetType().Name);
                    }
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    LogFailed(logger, holds.GetType().Name, ex);
                }
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Released {Count} unpaid holds ({Kind})")]
    private static partial void LogReleased(ILogger logger, int count, string kind);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Releasing unpaid holds failed ({Kind}); will retry")]
    private static partial void LogFailed(ILogger logger, string kind, Exception exception);
}
