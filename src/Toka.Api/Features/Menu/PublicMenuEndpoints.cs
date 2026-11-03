using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Menu;

/// <summary>The menu as guests see it: one Channel, no archived Dishes, no costs.</summary>
public static class PublicMenuEndpoints
{
    public sealed record PublicDish(Guid Id, LocalizedText Name, LocalizedText Description, Money GrossPrice, IReadOnlyList<string> Allergens, bool SoldOut);

    public sealed record PublicSection(Guid Id, LocalizedText Name, MenuKind Kind, IReadOnlyList<PublicDish> Dishes);

    public sealed record PublicCourse(int Position, LocalizedText? CourseName, LocalizedText Dish);

    public sealed record PublicSetMenu(
        Guid Id,
        LocalizedText Name,
        LocalizedText Description,
        SetMenuKind Kind,
        Money GrossPricePerGuest,
        IReadOnlyList<string> Allergens,
        IReadOnlyList<PublicCourse> Courses);

    public sealed record PublicMenu(IReadOnlyList<PublicSection> Sections, IReadOnlyList<PublicSetMenu> SetMenus);

    public static IEndpointRouteBuilder MapPublicMenuEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/api/menu", GetAsync).WithTags("Public menu").AllowAnonymous();
        return routes;
    }

    private static async Task<IResult> GetAsync(TokaDbContext db, RestaurantClock clock, CancellationToken ct, string channel = "dine-in")
    {
        if (!MenuCodes.TryParseChannels([channel], out var requested) || requested == Channels.None)
        {
            return Problems.Validation("channel", "Use 'dine-in' or 'online'.");
        }

        var currency = await db.RestaurantSettings.Select(s => s.Currency).SingleAsync(ct);
        var today = await clock.TodayAsync(ct);
        var sections = await db.MenuSections.AsNoTracking().OrderBy(s => s.Kind).ThenBy(s => s.SortOrder).ToListAsync(ct);
        var dishes = await db.Dishes.AsNoTracking()
            .Where(d => !d.IsArchived && (d.Channels & requested) == requested)
            // Online guests cannot order a Sold Out Dish, so it is not shown; the restaurant menu marks it instead.
            .Where(d => requested != Channels.Online || d.SoldOutOn != today)
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Name.En)
            .ToListAsync(ct);

        var dishesBySection = dishes.ToLookup(d => d.SectionId);
        var publicSections = sections
            .Where(s => dishesBySection[s.Id].Any())
            .Select(s => new PublicSection(s.Id, s.Name, s.Kind, [.. dishesBySection[s.Id].Select(d => ToPublic(d, currency, today))]))
            .ToList();

        // Set Menus are served in the restaurant only.
        var setMenus = requested == Channels.DineIn ? await PublicSetMenusAsync(db, currency, ct) : [];
        return TypedResults.Ok(new PublicMenu(publicSections, setMenus));
    }

    private static async Task<List<PublicSetMenu>> PublicSetMenusAsync(TokaDbContext db, string currency, CancellationToken ct)
    {
        var setMenus = await db.SetMenus.AsNoTracking().Where(s => !s.IsArchived).OrderBy(s => s.GrossPricePerGuest).ToListAsync(ct);
        var dishIds = setMenus.SelectMany(s => s.Courses).Select(c => c.DishId).Distinct().ToList();
        var dishes = await db.Dishes.AsNoTracking().Where(d => dishIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, ct);

        return [.. setMenus.Select(s => new PublicSetMenu(
            s.Id,
            s.Name,
            s.Description,
            s.Kind,
            new Money(s.GrossPricePerGuest, currency),
            SetMenu.AllergensOf(s.Courses.Select(c => dishes[c.DishId])).ToCodes(),
            [.. s.Courses.Select(c => new PublicCourse(c.Position, c.CourseName, dishes[c.DishId].Name))]))];
    }

    private static PublicDish ToPublic(Dish dish, string currency, DateOnly today) =>
        new(dish.Id, dish.Name, dish.Description, new Money(dish.GrossPrice, currency), dish.Allergens.ToCodes(), dish.SoldOutOn == today);
}
