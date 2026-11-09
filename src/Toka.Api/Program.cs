using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Demo;
using Toka.Api.Features.Reporting;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Floor;
using Toka.Api.Features.Guests;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Email;
using Toka.Api.Platform.Errors;
using Toka.Api.Platform.Security;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<TokaDbContext>("toka", configureDbContextOptions: options => options.UseSnakeCaseNamingConvention());
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddTokaProblemDetails();
builder.Services.AddValidation();
// Enums travel as kebab-case strings ("dine-in", "food"), never as numbers.
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.KebabCaseLower)));
builder.Services.AddDataProtection().SetApplicationName("Toka").PersistKeysToDbContext<TokaDbContext>();
builder.Services.AddStaffAuthentication(builder.Environment);
builder.Services.AddSingleton<RestaurantSettingsCache>();
builder.Services.AddScoped<RestaurantClock>();
// SignalR speaks the same JSON as the API: enums as kebab-case strings.
builder.Services.AddSingleton<HubSessions>();
builder.Services.AddSingleton<HubSessionFilter>();
builder.Services.AddSignalR(options => options.AddFilter<HubSessionFilter>()).AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.KebabCaseLower)));
builder.Services.AddScoped<MenuChanges>();
builder.Services.AddScoped<DishCosts>();
builder.Services.AddScoped<Availability>();
builder.Services.AddScoped<BookingMaker>();
builder.Services.AddScoped<RestaurantSettingsReader>();
builder.Services.AddScoped<ManagedBookings>();
builder.Services.AddScoped<CapacityClaims>();
builder.Services.AddScoped<BookingEmails>();
builder.Services.AddScoped<BookingChanges>();
builder.Services.AddScoped<DuplicateBookings>();
builder.Services.AddScoped<WalkIns>();
builder.Services.AddScoped<IFloorNotifier, FloorNotifier>();
builder.Services.AddScoped<SalesPricing>();
builder.Services.AddScoped<GuestBook>();
builder.Services.AddScoped<GuestStats>();
builder.Services.AddScoped<IGeocoder, DemoGeocoder>();
builder.Services.AddScoped<BasketPricer>();
builder.Services.AddScoped<OrderTaker>();
builder.Services.AddScoped<IKitchenNotifier, KitchenNotifier>();
builder.Services.AddScoped<IPaymentHandler, OrderPaymentHandler>();
builder.Services.AddTokaEmail(builder.Configuration);
builder.Services.AddScoped<IPaymentProvider, SimulatedPaymentProvider>();
builder.Services.AddScoped<IPaymentHandler, BookingDepositHandler>();
builder.Services.AddHostedService<Sweeper>();
builder.Services.AddHostedService<Warmup>();
builder.Services.AddScoped<ISweep, BookingHolds>();
builder.Services.AddScoped<ISweep, OrderLapses>();
builder.Services.AddScoped<CateringEmails>();
builder.Services.AddScoped<CateringQuotes>();
builder.Services.AddScoped<CateringChanges>();
builder.Services.AddScoped<IPaymentHandler, CateringDepositHandler>();
builder.Services.AddScoped<IPaymentHandler, CateringBalanceHandler>();
builder.Services.AddScoped<ISweep, QuoteExpiry>();
builder.Services.AddScoped<ISweep, BalanceReminders>();
builder.Services.AddDemoScenarios(builder.Configuration);

builder.Services.AddOpenApi();
builder.Services.AddSingleton((builder.Configuration.GetSection("Delivery").Get<DeliveryOptions>() ?? new DeliveryOptions()).ToZones());
builder.Services.AddTokaHosting(builder.Configuration);

var app = builder.Build();

app.UseTokaHosting();
app.UseTokaProblemDetails();
app.UseAuthentication();
app.UseAuthorization();
app.UseCsrfHeaderCheck();

app.MapDefaultEndpoints();
app.MapStaffEndpoints(app.Configuration);
app.MapStaffUserEndpoints();
app.MapSettingsEndpoints();
app.MapMenuEndpoints();
app.MapSetMenuEndpoints();
app.MapPublicMenuEndpoints();
app.MapSoldOutEndpoints();
app.MapCostingEndpoints();
app.MapAvailabilityEndpoints();
app.MapBookingEndpoints();
app.MapPaymentEndpoints();
app.MapFloorEndpoints();
app.MapWaitlistEndpoints();
app.MapBillEndpoints();
app.MapGuestEndpoints();
app.MapGuestPrivacyEndpoints();
app.MapBasketEndpoints();
app.MapOrderEndpoints();
app.MapKitchenEndpoints();
app.MapCateringEndpoints();
app.MapCateringStaffEndpoints();
app.MapQuoteEndpoints();
app.MapReportingEndpoints();
app.MapDemoEndpoints();
app.MapHub<OrderTrackingHub>(OrderTrackingHub.Path).AllowAnonymous();
app.MapHub<KitchenHub>(KitchenHub.Path).RequireAuthorization(StaffPolicies.Kitchen);
// The API description is for building against it, not for the public internet.
if (!app.Environment.IsProduction())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

app.MapWebApp();

app.Run();

public partial class Program;
