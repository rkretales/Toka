using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<TokaDbContext>("toka", configureDbContextOptions: options => options.UseSnakeCaseNamingConvention());
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddTokaProblemDetails();

var app = builder.Build();

app.UseTokaProblemDetails();
app.MapDefaultEndpoints();

app.Run();

public partial class Program;
