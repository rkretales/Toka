namespace Toka.Api.Platform;

/// <summary>
/// Work that falls due with time rather than with a request: a hold whose payment window passed, a
/// Quote that expired, a reminder that is due.
/// </summary>
public interface ISweep
{
    /// <summary>Does whatever has fallen due by now; returns how many records it handled.</summary>
    Task<int> SweepAsync(DateTimeOffset now, CancellationToken ct);
}

/// <summary>Once a minute, on the app's TimeProvider, runs every sweep.</summary>
public sealed partial class Sweeper(IServiceScopeFactory scopes, TimeProvider time, ILogger<Sweeper> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await using var scope = scopes.CreateAsyncScope();
            foreach (var holds in scope.ServiceProvider.GetServices<ISweep>())
            {
                try
                {
                    var released = await holds.SweepAsync(time.GetUtcNow(), stoppingToken);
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

    [LoggerMessage(Level = LogLevel.Information, Message = "Swept {Count} records ({Kind})")]
    private static partial void LogReleased(ILogger logger, int count, string kind);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sweep failed ({Kind}); will retry")]
    private static partial void LogFailed(ILogger logger, string kind, Exception exception);
}
