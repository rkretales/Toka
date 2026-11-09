using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.MigrationService;

var builder = Host.CreateApplicationBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<TokaDbContext>("toka", configureDbContextOptions: options => options.UseSnakeCaseNamingConvention());
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddStaffIdentity();
builder.Services.AddSingleton<RestaurantSettingsCache>();
builder.Services.AddScoped<RestaurantClock>();
builder.Services.AddHostedService<DatabaseInitializer>();

builder.Build().Run();
