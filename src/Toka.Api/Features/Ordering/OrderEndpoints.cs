using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Ordering;

public static class OrderEndpoints
{
    public sealed record GuestDto([property: Required, StringLength(120)] string Name, [property: Required, EmailAddress, StringLength(254)] string Email, [property: Required, StringLength(40)] string Phone);

    public sealed record OrderRequest(
        FulfilmentMethod Method,
        DateOnly Date,
        [property: Required, RegularExpression(@"^(asap|\d{2}:\d{2})$")] string Slot,
        [property: Required, MinLength(1)] BasketEndpoints.ItemRequest[] Items,
        decimal ExpectedTotal,
        [property: Required] GuestDto Guest,
        [property: StringLength(200)] string? Street,
        [property: StringLength(12)] string? Postcode,
        bool AgeConfirmed,
        [property: StringLength(500)] string? Notes,
        [property: RegularExpression("^(en|ja)$")] string? Language);

    public sealed record OrderResponse(Guid Id, string Reference, OrderStatus Status, FulfilmentMethod Method, string SlotTime, Money Total, Guid? PaymentId, string? TrackingToken);

    /// <summary>A line as sold, with the dish's names today so the Japanese page can name it; fees have none and are named by their kind.</summary>
    public sealed record TrackedLine(SaleLineKind Kind, string Name, LocalizedText? Names, int Quantity, Money Gross);

    public sealed record TrackedOrder(string Reference, OrderStatus Status, FulfilmentMethod Method, DateOnly Date, string SlotTime, IReadOnlyList<TrackedLine> Lines, Money Total, Guid? PaymentId, string? Address = null);

    public sealed record SlotOffer(string Time, bool Available, int OrdersLeft);

    public const string IdempotencyHeader = "Idempotency-Key";

    public static IEndpointRouteBuilder MapOrderEndpoints(this IEndpointRouteBuilder routes)
    {
        var orders = routes.MapGroup("/api").WithTags("Ordering").AllowAnonymous();
        orders.MapPost("/orders", SubmitAsync);
        orders.MapGet("/orders/track/{token}", TrackAsync);
        orders.MapGet("/fulfilment-slots", SlotsAsync);
        return routes;
    }

    private static async Task<IResult> SubmitAsync(OrderRequest request, HttpContext http, OrderTaker taker, RestaurantSettingsReader settings, RestaurantClock clock, CancellationToken ct)
    {
        var key = http.Request.Headers[IdempotencyHeader].ToString();
        if (key.Length is < 8 or > 64)
        {
            return Problems.Problem(400, "order.idempotency_key_required", $"Send an {IdempotencyHeader} header (8 to 64 characters) so a retried order is not placed twice.");
        }

        var draft = new OrderDraft(
            request.Method, request.Date, request.Slot, [.. request.Items.Select(i => new BasketItem(i.DishId, i.Quantity))], request.ExpectedTotal,
            request.Guest.Name.Trim(), request.Guest.Email.Trim(), request.Guest.Phone.Trim(), request.Street?.Trim(), request.Postcode?.Trim(),
            request.AgeConfirmed, request.Notes?.Trim() ?? "", request.Language ?? "en");

        var outcome = await taker.TakeAsync(key, draft, ct);
        var currency = await settings.CurrencyAsync(ct);
        if (outcome.Order is { } order)
        {
            var response = await ToResponseAsync(order, outcome.TrackingToken, currency, clock, ct);
            return outcome.Replayed ? TypedResults.Ok(response) : TypedResults.Created((string?)null, response);
        }

        return outcome.Refusal switch
        {
            OrderRefusal.KeyReused => Problems.Problem(422, "order.idempotency_key_reused", "This Idempotency-Key was already used for a different order."),
            OrderRefusal.BasketChanged => Problems.Conflict("order.basket_changed", "Your basket has changed since you saw it. Please check it and order again.",
                extensions: new Dictionary<string, object?> { ["basket"] = BasketEndpoints.ToResponse(outcome.Basket!, currency) }),
            OrderRefusal.BasketProblem => Problems.Problem(400, outcome.Basket!.Problems[0].Code, outcome.Basket.Problems[0].Message),
            OrderRefusal.AgeCheckRequired => Problems.Problem(400, "order.age_check_required", "Please confirm you are 18 or over: the order includes alcohol. ID is checked on hand-over."),
            OrderRefusal.NoSuchSlot => Problems.Problem(400, "order.no_such_slot", "We cannot have the order ready at that time. Please choose another."),
            OrderRefusal.SlotFull => Problems.Conflict("order.slot_full", "That time is full. Please choose another."),
            OrderRefusal.OutsideOrderingWindow => Problems.Validation("date", $"Orders can be placed for today and the next {OrderTaker.DaysAhead} days."),
            _ => throw new InvalidOperationException(),
        };
    }

    private static async Task<IResult> TrackAsync(string token, TokaDbContext db, RestaurantSettingsReader settings, RestaurantClock clock, CancellationToken ct)
    {
        var hash = ManageTokens.Hash(token);
        var order = await db.Orders.AsNoTracking().SingleOrDefaultAsync(o => o.TrackingTokenHash == hash, ct);
        if (order is null)
        {
            return Problems.NotFound("order.not_found", "This order link is not valid.");
        }

        var currency = await settings.CurrencyAsync(ct);
        var local = await clock.LocalAsync(order.SlotStartsAt, ct);
        var dishIds = order.Lines.Where(l => l.Kind == SaleLineKind.Dish && l.ItemId != null).Select(l => l.ItemId!.Value).ToList();
        var names = await db.Dishes.AsNoTracking().Where(d => dishIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.Name, ct);
        return TypedResults.Ok(new TrackedOrder(
            order.Reference, order.Status, order.Method, DateOnly.FromDateTime(local), local.ToString("HH:mm", CultureInfo.InvariantCulture),
            [.. order.Lines.Select(l => new TrackedLine(l.Kind, l.Name, l.ItemId is { } id && names.TryGetValue(id, out var name) ? name : null, l.Quantity, new Money(l.Gross, currency)))],
            new Money(order.Gross, currency),
            order.Status == OrderStatus.PendingPayment ? order.PaymentId : null,
            order.Method == FulfilmentMethod.Delivery ? $"{order.Street}, {order.Postcode}" : null));
    }

    private static async Task<IResult> SlotsAsync(DateOnly date, string method, TokaDbContext db, RestaurantClock clock, TimeProvider time, CancellationToken ct)
    {
        if (method is not ("delivery" or "takeaway"))
        {
            return Problems.Validation("method", "Use delivery or takeaway.");
        }

        var fulfilment = method == "delivery" ? FulfilmentMethod.Delivery : FulfilmentMethod.Takeaway;
        var zone = await clock.TimeZoneAsync(ct);
        var now = time.GetUtcNow();
        var slots = (await FulfilmentSlots.OpenOnAsync(db, date, ct)).Select(s => (Local: s, StartsAt: Availability.ToInstant(date, s, zone))).ToList();
        if (slots.Count == 0)
        {
            return TypedResults.Ok(Array.Empty<SlotOffer>());
        }

        var from = slots[0].StartsAt;
        var to = slots[^1].StartsAt;
        var counts = await db.Orders.AsNoTracking()
            .Where(o => o.SlotStartsAt >= from && o.SlotStartsAt <= to)
            .Where(Order.HoldsSlotPlace(now))
            .GroupBy(o => o.SlotStartsAt)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count, ct);

        var lead = FulfilmentSlots.LeadTime(fulfilment);
        return TypedResults.Ok(slots.Select(s =>
        {
            var left = FulfilmentSlots.OrdersPerSlot - counts.GetValueOrDefault(s.StartsAt);
            return new SlotOffer(s.Local.ToString("HH:mm", CultureInfo.InvariantCulture), left > 0 && s.StartsAt >= now + lead, Math.Max(left, 0));
        }).ToList());
    }

    private static async Task<OrderResponse> ToResponseAsync(Order order, string? trackingToken, string currency, RestaurantClock clock, CancellationToken ct)
    {
        var local = await clock.LocalAsync(order.SlotStartsAt, ct);
        return new OrderResponse(order.Id, order.Reference, order.Status, order.Method, local.ToString("HH:mm", CultureInfo.InvariantCulture), new Money(order.Gross, currency), order.PaymentId, trackingToken);
    }
}
