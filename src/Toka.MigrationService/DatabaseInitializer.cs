using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Reporting;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;

namespace Toka.MigrationService;

/// <summary>
/// Applies EF Core migrations and, in demo mode, seeds demo data; then stops the process.
/// Aspire starts the API only after this
/// completes, so the API never runs against an out-of-date schema.
/// </summary>
internal sealed partial class DatabaseInitializer(
    IServiceProvider services,
    IConfiguration configuration,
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

            if (configuration.GetValue<bool>("Demo:Enabled"))
            {
                await StaffSeeder.SeedAsync(scope.ServiceProvider, configuration["Demo:StaffPassword"]
                    ?? throw new InvalidOperationException("Demo:StaffPassword is required when demo mode is on."));
                await DemoMenuSeeder.SeedAsync(db, stoppingToken);
                var today = await scope.ServiceProvider.GetRequiredService<RestaurantClock>().TodayAsync(stoppingToken);
                await DemoCostingSeeder.SeedAsync(db, today, stoppingToken);
                await DemoCateringSeeder.SeedAsync(db, stoppingToken);
                await DemoHistorySeeder.SeedAsync(db, scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(), stoppingToken);
                LogSeeded(logger);
            }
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

    [LoggerMessage(Level = LogLevel.Information, Message = "Demo data seeded")]
    private static partial void LogSeeded(ILogger logger);
}
