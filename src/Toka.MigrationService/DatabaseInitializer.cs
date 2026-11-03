using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;

namespace Toka.MigrationService;

/// <summary>
/// Applies EF Core migrations, then stops the process. Aspire starts the API only after this
/// completes, so the API never runs against an out-of-date schema.
/// </summary>
internal sealed partial class DatabaseInitializer(
    IServiceProvider services,
    IHostApplicationLifetime lifetime,
    ILogger<DatabaseInitializer> logger) : BackgroundService
{
    public static readonly ActivitySource ActivitySource = new("Toka.MigrationService");

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var activity = ActivitySource.StartActivity("Initialise database");
        try
        {
            await using var scope = services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            await db.Database.MigrateAsync(stoppingToken);
            LogMigrated(logger);
        }
        catch (Exception ex)
        {
            activity?.AddException(ex);
            throw;
        }

        lifetime.StopApplication();
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Database migrated")]
    private static partial void LogMigrated(ILogger logger);
}
