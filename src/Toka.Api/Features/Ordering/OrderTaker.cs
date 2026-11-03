using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Guests;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Ordering;

public sealed record OrderDraft(
    FulfilmentMethod Method,
    DateOnly Date,
    string Slot,
    IReadOnlyList<BasketItem> Items,
    decimal ExpectedTotal,
    string GuestName,
    string GuestEmail,
    string GuestPhone,
    string? Street,
    string? Postcode,
    bool AgeConfirmed,
    string Notes,
    string Language);

public enum OrderRefusal
{
    KeyReused,
    BasketChanged,
    BasketProblem,
    AgeCheckRequired,
    NoSuchSlot,
    SlotFull,
    OutsideOrderingWindow,
}

public sealed record OrderOutcome(Order? Order, string? TrackingToken, bool Replayed, OrderRefusal? Refusal, PricedBasket? Basket);

/// <summary>
/// Takes an Order (R35–R36): idempotent on the client's key, priced on the server, refused with the
/// new basket if what the guest saw has changed, and holding its Fulfilment Slot under a row lock.
/// </summary>
public sealed class OrderTaker(
    TokaDbContext db,
    BasketPricer pricer,
    GuestBook guests,
    IPaymentProvider payments,
    RestaurantClock clock,
    TimeProvider time,
    IDataProtectionProvider protection)
{
    public static readonly TimeSpan PaymentWindow = TimeSpan.FromMinutes(10);

    /// <summary>How far ahead an Order can be placed: today and the next seven days.</summary>
    public const int DaysAhead = 7;

    private readonly IDataProtector _trackingTokens = protection.CreateProtector("Toka.TrackingLinks");

    public async Task<OrderOutcome> TakeAsync(string idempotencyKey, OrderDraft draft, CancellationToken ct)
    {
        var requestHash = Hash(draft);
        if (await ReplayAsync(idempotencyKey, requestHash, ct) is { } replay)
        {
            return replay;
        }

        // After the replay check, so a retry that crosses midnight still gets its Order back.
        var today = await clock.TodayAsync(ct);
        if (draft.Date < today || draft.Date > today.AddDays(DaysAhead))
        {
            return new OrderOutcome(null, null, false, OrderRefusal.OutsideOrderingWindow, null);
        }

        var basket = await pricer.PriceAsync(draft.Method, draft.Postcode, draft.Items, draft.Date, ct);
        if (basket.Problems.Any(p => p.Code is "order.sold_out" or "order.not_available_online") || basket.Total != draft.ExpectedTotal)
        {
            return new OrderOutcome(null, null, false, OrderRefusal.BasketChanged, basket);
        }

        if (!basket.CanOrder)
        {
            return new OrderOutcome(null, null, false, OrderRefusal.BasketProblem, basket);
        }

        if (basket.RequiresAgeCheck && !draft.AgeConfirmed)
        {
            return new OrderOutcome(null, null, false, OrderRefusal.AgeCheckRequired, basket);
        }

        var zone = await clock.TimeZoneAsync(ct);
        var now = time.GetUtcNow();
        var localNow = TimeZoneInfo.ConvertTime(now, zone);
        var open = await FulfilmentSlots.OpenOnAsync(db, draft.Date, ct);
        TimeOnly? slot = draft.Slot == "asap"
            ? FulfilmentSlots.Earliest(open, draft.Date == DateOnly.FromDateTime(localNow.DateTime) ? TimeOnly.FromDateTime(localNow.DateTime) : TimeOnly.MinValue, draft.Method)
            : TimeOnly.TryParseExact(draft.Slot, "HH:mm", out var chosen) ? chosen : null;
        if (slot is null || !open.Contains(slot.Value))
        {
            return new OrderOutcome(null, null, false, OrderRefusal.NoSuchSlot, basket);
        }

        var slotStartsAt = Availability.ToInstant(draft.Date, slot.Value, zone);
        if (slotStartsAt < now + FulfilmentSlots.LeadTime(draft.Method))
        {
            return new OrderOutcome(null, null, false, OrderRefusal.NoSuchSlot, basket);
        }

        var (trackingToken, trackingHash) = ManageTokens.Issue();
        Order? order = null;
        var taken = false;
        try
        {
            taken = await db.InTransactionAsync(async (_, cancellation) =>
            {
                db.ChangeTracker.Clear();
                if (!await ClaimSlotAsync(slotStartsAt, now, cancellation))
                {
                    return false;
                }

                order = new Order
                {
                    Reference = References.New("TO"),
                    Method = draft.Method,
                    Status = OrderStatus.PendingPayment,
                    SlotStartsAt = slotStartsAt,
                    GuestName = draft.GuestName,
                    GuestEmail = draft.GuestEmail,
                    GuestPhone = draft.GuestPhone,
                    Street = draft.Street ?? "",
                    Postcode = draft.Postcode ?? "",
                    DistanceKm = basket.DistanceKm,
                    Notes = draft.Notes,
                    AgeConfirmed = draft.AgeConfirmed,
                    IdempotencyKey = idempotencyKey,
                    RequestHash = requestHash,
                    TrackingTokenHash = trackingHash,
                    ProtectedTrackingToken = _trackingTokens.Protect(trackingToken),
                    CreatedAt = now,
                    PaymentDueBy = now + PaymentWindow,
                };
                order.AddLines(basket.Lines);
                order.GuestId = await guests.AttachAsync(new GuestContact(draft.GuestEmail, draft.GuestName, draft.GuestPhone, draft.Language, Menu.Allergens.None, false), cancellation);
                db.Orders.Add(order);
                await db.SaveChangesAsync(cancellation);
                order.PaymentId = (await payments.RequestAsync(PaymentPurpose.Order, order.Id, order.Gross, $"Order {order.Reference}", cancellation)).Id;
                await db.SaveChangesAsync(cancellation);
                return true;
            }, ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_orders_idempotency_key" })
        {
            // The same key arrived twice at once and the other request won: answer as it did.
            db.ChangeTracker.Clear();
            return await ReplayAsync(idempotencyKey, requestHash, ct) ?? throw new InvalidOperationException("Idempotent order vanished.", ex);
        }

        return taken
            ? new OrderOutcome(order, trackingToken, false, null, basket)
            : new OrderOutcome(null, null, false, OrderRefusal.SlotFull, basket);
    }

    /// <summary>Lock the slot row, then count: concurrent orders for the slot queue behind the lock (R32).</summary>
    private async Task<bool> ClaimSlotAsync(DateTimeOffset slotStartsAt, DateTimeOffset now, CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO order_slots (starts_at) VALUES ({slotStartsAt}) ON CONFLICT DO NOTHING", ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM order_slots WHERE starts_at = {slotStartsAt} FOR UPDATE", ct);
        var taken = await db.Orders.Where(o => o.SlotStartsAt == slotStartsAt).CountAsync(Order.HoldsSlotPlace(now), ct);
        return taken < FulfilmentSlots.OrdersPerSlot;
    }

    private async Task<OrderOutcome?> ReplayAsync(string key, string requestHash, CancellationToken ct)
    {
        var existing = await db.Orders.AsNoTracking().SingleOrDefaultAsync(o => o.IdempotencyKey == key, ct);
        if (existing is null)
        {
            return null;
        }

        if (existing.RequestHash != requestHash)
        {
            return new OrderOutcome(null, null, false, OrderRefusal.KeyReused, null);
        }

        // An anonymised Order has no token left to give back.
        var token = existing.ProtectedTrackingToken.Length == 0 ? null : _trackingTokens.Unprotect(existing.ProtectedTrackingToken);
        return new OrderOutcome(existing, token, Replayed: true, null, null);
    }

    /// <summary>A stable fingerprint of what was asked for, so a reused key with a different body is spotted.</summary>
    private static string Hash(OrderDraft draft) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(draft with { Items = [.. draft.Items.OrderBy(i => i.DishId)] }))));
}
