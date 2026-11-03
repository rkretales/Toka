using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;
using Toka.Api.Platform.Security;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<TokaDbContext>("toka", configureDbContextOptions: options => options.UseSnakeCaseNamingConvention());
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddTokaProblemDetails();
builder.Services.AddDataProtection().SetApplicationName("Toka").PersistKeysToDbContext<TokaDbContext>();
builder.Services.AddStaffAuthentication();

var app = builder.Build();

app.UseTokaProblemDetails();
app.UseAuthentication();
app.UseAuthorization();
app.UseCsrfHeaderCheck();

app.MapDefaultEndpoints();
app.MapStaffEndpoints(app.Configuration);

app.Run();

public partial class Program;
