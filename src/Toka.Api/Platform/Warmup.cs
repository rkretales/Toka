using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Platform;

/// <summary>
/// Pays the first-request costs at start-up instead of on someone's first click: EF builds its
/// model, the connection pool opens, and the restaurant settings land in their cache.
/// </summary>
public sealed partial class Warmup(IServiceScopeFactory scopes, ILogger<Warmup> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            await scope.ServiceProvider.GetRequiredService<RestaurantSettingsCache>().GetAsync(db, stoppingToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Not fatal: the first real request does the same work.
            LogFailed(logger, ex);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Start-up warm-up failed")]
    private static partial void LogFailed(ILogger logger, Exception exception);
}
