using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Menu;

/// <summary>Live menu updates for open guest pages. Guests only listen; nothing is sent to the server.</summary>
public sealed class MenuHub : Hub
{
    public const string Path = "/hubs/menu";
}

/// <summary>Sold Out (R5): the kitchen takes a Dish off for the rest of the restaurant day.</summary>
public static class SoldOutEndpoints
{
    public sealed record KitchenDish(Guid Id, LocalizedText Name, LocalizedText Section, bool SoldOut);

    public static IEndpointRouteBuilder MapSoldOutEndpoints(this IEndpointRouteBuilder routes)
    {
        var kitchen = routes.MapGroup("/api/staff/kitchen").WithTags("Kitchen").RequireAuthorization(StaffPolicies.Kitchen);

        kitchen.MapGet("/dishes", ListAsync);
        kitchen.MapPut("/sold-out/{dishId:guid}", (Guid dishId, TokaDbContext db, RestaurantClock clock, IHubContext<MenuHub> hub, CancellationToken ct) =>
            SetAsync(dishId, soldOut: true, db, clock, hub, ct));
        kitchen.MapDelete("/sold-out/{dishId:guid}", (Guid dishId, TokaDbContext db, RestaurantClock clock, IHubContext<MenuHub> hub, CancellationToken ct) =>
            SetAsync(dishId, soldOut: false, db, clock, hub, ct));

        routes.MapHub<MenuHub>(MenuHub.Path).AllowAnonymous();
        return routes;
    }

    private static async Task<Ok<List<KitchenDish>>> ListAsync(TokaDbContext db, RestaurantClock clock, CancellationToken ct)
    {
        var today = await clock.TodayAsync(ct);
        var dishes = await (
            from dish in db.Dishes.AsNoTracking()
            join section in db.MenuSections on dish.SectionId equals section.Id
            where !dish.IsArchived
            orderby section.Kind, section.SortOrder, dish.SortOrder
            select new KitchenDish(dish.Id, dish.Name, section.Name, dish.SoldOutOn == today)).ToListAsync(ct);
        return TypedResults.Ok(dishes);
    }

    private static async Task<IResult> SetAsync(Guid dishId, bool soldOut, TokaDbContext db, RestaurantClock clock, IHubContext<MenuHub> hub, CancellationToken ct)
    {
        DateOnly? soldOutOn = soldOut ? await clock.TodayAsync(ct) : null;
        var updated = await db.Dishes.Where(d => d.Id == dishId).ExecuteUpdateAsync(s => s.SetProperty(d => d.SoldOutOn, soldOutOn), ct);
        if (updated == 0)
        {
            return Problems.NotFound("menu.dish_not_found", "There is no dish with that id.");
        }

        await hub.Clients.All.SendAsync("DishAvailabilityChanged", dishId, soldOut, ct);
        return TypedResults.NoContent();
    }
}
