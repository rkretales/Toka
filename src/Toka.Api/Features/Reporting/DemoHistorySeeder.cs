using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Demo;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Sales;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Reporting;

/// <summary>
/// Writes <see cref="DemoHistory"/> into the demo database: reads the menu, the Packages and the
/// Price History so every sold line carries the Cost Snapshot of its own day (ADR 0004). The demo
/// keeps itself current: once the newest Bill is more than two days old, the trading history is
/// cleared and generated again up to now, so the dashboards always show the last six months.
/// </summary>
public static class DemoHistorySeeder
{
    public static readonly TimeSpan StaleAfter = TimeSpan.FromDays(2);

    /// <summary>Everything a guest or a service produced; the menu, costing, settings and staff stay.</summary>
    private const string TradingTables =
        "bill_lines, bills, booking_assignments, bookings, counter_seatings, order_lines, orders, order_slots, quote_lines, quote_versions, catering_events, payments, waitlist_entries, guests";

    public static async Task SeedAsync(TokaDbContext db, DateTimeOffset now, CancellationToken ct)
    {
        // Hand-testing scenarios (Demo:Scenarios) are rewritten daily; only the history's own rows say how old it is.
        var hasTrading = await db.Bookings.AnyAsync(b => !Regex.IsMatch(b.Reference, DemoScenarios.ReferencePattern), ct)
            || await db.Orders.AnyAsync(o => !Regex.IsMatch(o.Reference, DemoScenarios.ReferencePattern), ct);
        var newestBill = await db.Bills
            .Where(bill => db.Bookings.Any(b => b.Id == bill.BookingId && !Regex.IsMatch(b.Reference, DemoScenarios.ReferencePattern)))
            .MaxAsync(b => (DateTimeOffset?)b.ClosedAt, ct);
        // Trading without any Bill is not the demo's own history: leave it alone.
        if (hasTrading && (newestBill is null || newestBill > now - StaleAfter))
        {
            return;
        }

        var history = await GenerateAsync(db, now, ct);
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            if (hasTrading)
            {
                await db.Database.ExecuteSqlRawAsync($"TRUNCATE TABLE {TradingTables} CASCADE", cancellation);
            }

            db.ChangeTracker.AutoDetectChangesEnabled = false;
            db.Guests.AddRange(history.Guests);
            db.Bookings.AddRange(history.Bookings);
            db.BookingAssignments.AddRange(history.Assignments);
            db.Bills.AddRange(history.Bills);
            db.Orders.AddRange(history.Orders);
            db.CateringEvents.AddRange(history.CateringEvents);
            db.QuoteVersions.AddRange(history.QuoteVersions);
            await db.SaveChangesAsync(cancellation);
            db.ChangeTracker.AutoDetectChangesEnabled = true;
            return true;
        }, ct);
        db.ChangeTracker.Clear();
    }

    private static async Task<DemoHistoryData> GenerateAsync(TokaDbContext db, DateTimeOffset now, CancellationToken ct)
    {
        var settings = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZone);
        var rates = await db.VatCategories.AsNoTracking().ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);
        var foodRate = rates.GetValueOrDefault(Settings.VatCategory.Food);
        decimal Rate(string code) => rates.TryGetValue(code, out var rate) ? rate : foodRate;

        // A stable order, so the fixed seed gives the same history from the same menu (the database returns rows in any order).
        var sections = await db.MenuSections.AsNoTracking().ToDictionaryAsync(s => s.Id, s => (s.Kind, s.SortOrder), ct);
        var dishes = (await db.Dishes.AsNoTracking().Where(d => !d.IsArchived).ToListAsync(ct))
            .OrderBy(d => sections[d.SectionId].SortOrder).ThenBy(d => d.SortOrder).ThenBy(d => d.Name.En, StringComparer.Ordinal).ToList();
        var setMenus = (await db.SetMenus.AsNoTracking().Where(s => !s.IsArchived).ToListAsync(ct)).OrderBy(s => s.Name.En, StringComparer.Ordinal).ToList();
        var packages = (await db.CateringPackages.AsNoTracking().Where(p => !p.IsArchived).ToListAsync(ct)).OrderBy(p => p.SortOrder).ThenBy(p => p.Name.En, StringComparer.Ordinal).ToList();

        var catalogue = new DemoCatalogue(
            [
                .. dishes.Select(d => new DemoItem(d.Id, SaleLineKind.Dish, d.Name.En, d.GrossPrice, Rate(d.VatCategoryCode), sections[d.SectionId].Kind == MenuKind.Drink,
                    d.VatCategoryCode == Settings.VatCategory.Alcohol, d.Channels.HasFlag(Channels.DineIn), d.Channels.HasFlag(Channels.Online), null)),
                .. setMenus.Select(s => new DemoItem(s.Id, SaleLineKind.SetMenu, s.Name.En, s.GrossPricePerGuest, Rate(s.VatCategoryCode), false, false, true, false, s.Kind)),
            ],
            [.. packages.Select(p => new DemoPackage(p.Id, p.Name.En, p.PricePerGuest, Rate(p.VatCategoryCode), p.MinGuests))],
            Rate(Settings.VatCategory.DeliveryFee),
            foodRate);

        var costs = await CostTableAsync(new DishCosts(db), [.. dishes.Select(d => d.Id)], setMenus, packages, now, zone, ct);
        return DemoHistory.Generate(catalogue, (id, on) => costs.TryGetValue((id, on), out var cost) ? cost : null, now, zone, settings.Currency);
    }

    /// <summary>The cost of every Dish, Set Menu and Package on every day of the history, from the Price History in effect that day.</summary>
    private static async Task<Dictionary<(Guid Item, DateOnly Day), decimal>> CostTableAsync(
        DishCosts dishCosts, List<Guid> dishIds, List<SetMenu> setMenus, List<Catering.CateringPackage> packages, DateTimeOffset now, TimeZoneInfo zone, CancellationToken ct)
    {
        var table = new Dictionary<(Guid, DateOnly), decimal>();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        for (var day = today.AddDays(-DemoHistory.HistoryDays - 50); day <= today.AddDays(DemoHistory.UpcomingDays + 50); day = day.AddDays(1))
        {
            var costs = await dishCosts.OnAsync(dishIds, day, ct);
            foreach (var (id, cost) in costs)
            {
                table[(id, day)] = cost.Amount;
            }

            foreach (var setMenu in setMenus.Where(s => s.Courses.All(c => costs.ContainsKey(c.DishId))))
            {
                table[(setMenu.Id, day)] = setMenu.Courses.Sum(c => costs[c.DishId].Amount);
            }

            foreach (var package in packages.Where(p => p.DishIds.Count > 0 && p.DishIds.All(costs.ContainsKey)))
            {
                table[(package.Id, day)] = package.DishIds.Sum(d => costs[d].Amount);
            }
        }

        return table;
    }
}
