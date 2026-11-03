using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Ordering;

/// <summary>The Kitchen Screen (R37) and the Managers' order list.</summary>
public static class KitchenEndpoints
{
    public sealed record KitchenLine(string Name, int Quantity);

    public sealed record KitchenOrder(
        Guid Id,
        string Reference,
        OrderStatus Status,
        FulfilmentMethod Method,
        string SlotTime,
        string GuestName,
        string GuestPhone,
        string Address,
        string Notes,
        bool AgeCheck,
        IReadOnlyList<KitchenLine> Lines);

    public sealed record ManagerOrder(Guid Id, string Reference, OrderStatus Status, FulfilmentMethod Method, string SlotTime, string GuestName, Money Total);

    public sealed record StatusRequest(OrderStatus Status);

    private static readonly OrderStatus[] OnTheBoard =
        [OrderStatus.Placed, OrderStatus.Accepted, OrderStatus.Preparing, OrderStatus.Ready, OrderStatus.OutForDelivery, OrderStatus.Completed, OrderStatus.Rejected];

    public static IEndpointRouteBuilder MapKitchenEndpoints(this IEndpointRouteBuilder routes)
    {
        var kitchen = routes.MapGroup("/api/staff").WithTags("Kitchen").RequireAuthorization(StaffPolicies.Kitchen);
        kitchen.MapGet("/kitchen/orders", BoardAsync);
        kitchen.MapPost("/orders/{id:guid}/status", SetStatusAsync);
        routes.MapGet("/api/staff/orders", ListAsync).WithTags("Kitchen").RequireAuthorization(StaffPolicies.Manage);
        return routes;
    }

    private static async Task<IResult> BoardAsync(DateOnly date, TokaDbContext db, RestaurantClock clock, CancellationToken ct)
    {
        var (from, to, zone) = await DayAsync(date, clock, ct);
        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.SlotStartsAt >= from && o.SlotStartsAt < to && OnTheBoard.Contains(o.Status))
            .OrderBy(o => o.SlotStartsAt).ThenBy(o => o.PlacedAt)
            .ToListAsync(ct);
        return TypedResults.Ok(orders.Select(o => new KitchenOrder(
            o.Id, o.Reference, o.Status, o.Method, Local(o.SlotStartsAt, zone), o.GuestName, o.GuestPhone,
            o.Method == FulfilmentMethod.Delivery ? $"{o.Street}, {o.Postcode}" : "", o.Notes, o.AgeConfirmed,
            [.. o.Lines.Where(l => l.ItemId != null).Select(l => new KitchenLine(l.Name, l.Quantity))])).ToList());
    }

    private static async Task<IResult> ListAsync(DateOnly date, TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var (from, to, zone) = await DayAsync(date, clock, ct);
        var currency = await settings.CurrencyAsync(ct);
        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.SlotStartsAt >= from && o.SlotStartsAt < to && o.Status != OrderStatus.Lapsed)
            .OrderBy(o => o.SlotStartsAt)
            .ToListAsync(ct);
        return TypedResults.Ok(orders.Select(o => new ManagerOrder(o.Id, o.Reference, o.Status, o.Method, Local(o.SlotStartsAt, zone), o.GuestName, new Money(o.Gross, currency))).ToList());
    }

    private static async Task<IResult> SetStatusAsync(Guid id, StatusRequest request, TokaDbContext db, IPaymentProvider payments, IKitchenNotifier notifier, CancellationToken ct)
    {
        var result = await TransitionAsync(id, request.Status, db, payments, ct);
        if (result is null)
        {
            await notifier.OrderChangedAsync(id, ct);
            return TypedResults.NoContent();
        }

        return result;
    }

    /// <summary>Moves an Order under a row lock; a rejection refunds it in the same transaction. Null when done.</summary>
    private static async Task<IResult?> TransitionAsync(Guid id, OrderStatus to, TokaDbContext db, IPaymentProvider payments, CancellationToken ct)
    {
        IResult? problem = null;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            problem = null;
            db.ChangeTracker.Clear();
            var order = await db.Orders.FromSql($"SELECT * FROM orders WHERE id = {id} FOR UPDATE").SingleOrDefaultAsync(cancellation);
            if (order is null)
            {
                problem = Problems.NotFound("order.not_found", "There is no order with that id.");
                return false;
            }

            if (!OrderTransitions.Allowed(order.Method, order.Status, to))
            {
                problem = Problems.Conflict("order.transition_not_allowed", $"A {order.Status} {order.Method} order cannot become {to}.");
                return false;
            }

            order.Status = to;
            await db.SaveChangesAsync(cancellation);
            if (to == OrderStatus.Rejected && order.PaymentId is { } paymentId)
            {
                await payments.RefundAsync(paymentId, order.Gross, cancellation);
            }

            return true;
        }, ct);
        return problem;
    }

    private static async Task<(DateTimeOffset From, DateTimeOffset To, TimeZoneInfo Zone)> DayAsync(DateOnly date, RestaurantClock clock, CancellationToken ct)
    {
        var zone = await clock.TimeZoneAsync(ct);
        return (Availability.ToInstant(date, TimeOnly.MinValue, zone), Availability.ToInstant(date.AddDays(1), TimeOnly.MinValue, zone), zone);
    }

    private static string Local(DateTimeOffset instant, TimeZoneInfo zone) => TimeZoneInfo.ConvertTime(instant, zone).ToString("HH:mm", CultureInfo.InvariantCulture);
}
