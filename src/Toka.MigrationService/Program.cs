using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;
using Toka.MigrationService;

var builder = Host.CreateApplicationBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<TokaDbContext>("toka", configureDbContextOptions: options => options.UseSnakeCaseNamingConvention());
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddHostedService<DatabaseInitializer>();

builder.Build().Run();
