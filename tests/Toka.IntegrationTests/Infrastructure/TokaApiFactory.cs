using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using Testcontainers.PostgreSql;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Email;

namespace Toka.IntegrationTests.Infrastructure;

/// <summary>
/// Hosts the real API against a real PostgreSQL. One container is shared by the whole test run;
/// each factory gets its own freshly migrated database, so test classes never see each other's data.
/// </summary>
public sealed class TokaApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string StaffPassword = "Test-only-password-1";
    public const string ManagerEmail = StaffSeeder.ManagerEmail;

    private static readonly Lazy<Task<PostgreSqlContainer>> SharedContainer = new(StartContainerAsync);

    private string _connectionString = "";

    /// <summary>The clock the API reads. Starts at a fixed instant; tests move it explicitly.</summary>
    public FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2026, 11, 3, 9, 0, 0, TimeSpan.Zero));

    /// <summary>Every email the API sent, instead of SMTP.</summary>
    public InMemoryEmailSender Emails { get; } = new();

    public async ValueTask InitializeAsync()
    {
        var container = await SharedContainer.Value;
        var database = $"toka_test_{Guid.NewGuid():N}";
        await using (var admin = new NpgsqlConnection(container.GetConnectionString()))
        {
            await admin.OpenAsync();
            await using var create = new NpgsqlCommand($"CREATE DATABASE \"{database}\"", admin);
            await create.ExecuteNonQueryAsync();
        }

        _connectionString = new NpgsqlConnectionStringBuilder(container.GetConnectionString()) { Database = database }.ConnectionString;

        // Migrate before the host starts, as the migration worker does in Aspire, so nothing in
        // the API (the Data Protection key ring, for one) ever sees a missing table.
        var options = new DbContextOptionsBuilder<TokaDbContext>().UseNpgsql(_connectionString).UseSnakeCaseNamingConvention().Options;
        await using (var db = new TokaDbContext(options))
        {
            await db.Database.MigrateAsync();
        }

        await using var scope = Services.CreateAsyncScope();
        await StaffSeeder.SeedAsync(scope.ServiceProvider, StaffPassword);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:toka", _connectionString);
        builder.UseSetting("Demo:Enabled", "true");
        builder.UseSetting("SignIn:AttemptsPerMinute", "10000");
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(Emails);
        });
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        GC.SuppressFinalize(this);
    }

    private static async Task<PostgreSqlContainer> StartContainerAsync()
    {
        var container = new PostgreSqlBuilder("postgres:17-alpine").Build();
        await container.StartAsync();
        return container;
    }
}
