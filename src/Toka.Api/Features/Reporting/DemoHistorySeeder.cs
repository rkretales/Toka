using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Sales;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Reporting;

/// <summary>
/// Writes <see cref="DemoHistory"/> into an empty demo database: reads the menu, the Packages and the
/// Price History so every sold line carries the Cost Snapshot it would have had on its day (ADR 0004).
/// </summary>
public static class DemoHistorySeeder
{
    public static async Task SeedAsync(TokaDbContext db, DateTimeOffset now, CancellationToken ct)
    {
        if (await db.Bookings.AnyAsync(ct) || await db.Orders.AnyAsync(ct))
        {
            return;
        }

        var settings = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(settings.TimeZone);
        var rates = await db.VatCategories.AsNoTracking().ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);
        var sections = await db.MenuSections.AsNoTracking().ToDictionaryAsync(s => s.Id, s => s.Kind, ct);
        var dishes = await db.Dishes.AsNoTracking().Where(d => !d.IsArchived).ToListAsync(ct);
        var setMenus = await db.SetMenus.AsNoTracking().Where(s => !s.IsArchived).ToListAsync(ct);
        var packages = await db.CateringPackages.AsNoTracking().Where(p => !p.IsArchived).ToListAsync(ct);

        var catalogue = new DemoCatalogue(
            [
                .. dishes.Select(d => new DemoItem(d.Id, SaleLineKind.Dish, d.Name.En, d.GrossPrice, rates[d.VatCategoryCode], sections[d.SectionId] == MenuKind.Drink,
                    d.VatCategoryCode == Settings.VatCategory.Alcohol, d.Channels.HasFlag(Channels.DineIn), d.Channels.HasFlag(Channels.Online), null)),
                .. setMenus.Select(s => new DemoItem(s.Id, SaleLineKind.SetMenu, s.Name.En, s.GrossPricePerGuest, rates[s.VatCategoryCode], false, false, true, false, s.Kind)),
            ],
            [.. packages.Select(p => new DemoPackage(p.Id, p.Name.En, p.PricePerGuest, rates[p.VatCategoryCode], p.MinGuests))],
            rates[Settings.VatCategory.DeliveryFee],
            rates[Settings.VatCategory.Food]);

        var costs = await CostTableAsync(new DishCosts(db), dishes.Select(d => d.Id).ToList(), setMenus, packages, now, zone, ct);
        var history = DemoHistory.Generate(catalogue, (id, on) => costs.TryGetValue((id, WeekOf(on)), out var cost) ? cost : null, now, zone, settings.Currency);

        db.ChangeTracker.AutoDetectChangesEnabled = false;
        db.Guests.AddRange(history.Guests);
        db.Bookings.AddRange(history.Bookings);
        db.BookingAssignments.AddRange(history.Assignments);
        db.Bills.AddRange(history.Bills);
        db.Orders.AddRange(history.Orders);
        db.CateringEvents.AddRange(history.CateringEvents);
        db.QuoteVersions.AddRange(history.QuoteVersions);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.AutoDetectChangesEnabled = true;
        db.ChangeTracker.Clear();
    }

    /// <summary>Costs per week rather than per day: prices change weekly at most, and it keeps seeding quick.</summary>
    private static async Task<Dictionary<(Guid Item, DateOnly Week), decimal>> CostTableAsync(
        DishCosts dishCosts, List<Guid> dishIds, List<SetMenu> setMenus, List<Catering.CateringPackage> packages, DateTimeOffset now, TimeZoneInfo zone, CancellationToken ct)
    {
        var table = new Dictionary<(Guid, DateOnly), decimal>();
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        for (var week = WeekOf(today.AddDays(-DemoHistory.HistoryDays - 7)); week <= today.AddDays(DemoHistory.UpcomingDays + 7); week = week.AddDays(7))
        {
            var costs = await dishCosts.OnAsync(dishIds, week, ct);
            foreach (var (id, cost) in costs)
            {
                table[(id, week)] = cost.Amount;
            }

            foreach (var setMenu in setMenus.Where(s => s.Courses.All(c => costs.ContainsKey(c.DishId))))
            {
                table[(setMenu.Id, week)] = setMenu.Courses.Sum(c => costs[c.DishId].Amount);
            }

            foreach (var package in packages.Where(p => p.DishIds.Count > 0 && p.DishIds.All(costs.ContainsKey)))
            {
                table[(package.Id, week)] = package.DishIds.Sum(d => costs[d].Amount);
            }
        }

        return table;
    }

    private static DateOnly WeekOf(DateOnly day) => day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
}
