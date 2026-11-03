using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Catering;

/// <summary>A line a Manager puts on a Quote: a Package for so many guests, or a free line (delivery, staff, hire).</summary>
public sealed record QuoteLineRequest(Guid? PackageId, string? Name, int Quantity, decimal? UnitGross, string? VatCategory);

public enum QuoteRefusal
{
    NotFound,
    WrongStatus,
    InvalidLine,
    TooLate,
    Anonymised,
}

public sealed record QuoteOutcome(QuoteVersion? Version, CateringEvent? Event, QuoteRefusal? Refusal, string? Problem = null);

/// <summary>
/// Writes Quote Versions (R39, R41). Every change to what the client pays is a new immutable Version,
/// priced line by line with its VAT split and Cost Snapshot, like any other sale (ADR 0003, 0004).
/// </summary>
public sealed class CateringQuotes(TokaDbContext db, DishCosts costs, RestaurantSettingsReader settings, RestaurantClock clock, TimeProvider time, CateringEmails emails)
{
    /// <summary>A Manager sends a new Version; the first one issues the Manage Link the client opens it with.</summary>
    public async Task<QuoteOutcome> SendAsync(Guid eventId, IReadOnlyList<QuoteLineRequest> requested, string note, CancellationToken ct)
    {
        QuoteOutcome? outcome = null;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            var cateringEvent = await LockAsync(eventId, cancellation);
            if (cateringEvent is null)
            {
                outcome = new QuoteOutcome(null, null, QuoteRefusal.NotFound);
                return false;
            }

            if (!CateringTransitions.Allowed(cateringEvent.Status, CateringStatus.Quoted))
            {
                outcome = new QuoteOutcome(null, cateringEvent, QuoteRefusal.WrongStatus);
                return false;
            }

            if (!CateringRules.CanQuote(cateringEvent.StartsAt, time.GetUtcNow()))
            {
                outcome = new QuoteOutcome(null, cateringEvent, QuoteRefusal.TooLate);
                return false;
            }

            if (cateringEvent.GuestEmail.Length == 0)
            {
                outcome = new QuoteOutcome(null, cateringEvent, QuoteRefusal.Anonymised);
                return false;
            }

            var (lines, problem) = await PriceAsync(requested, cancellation);
            if (problem is not null)
            {
                outcome = new QuoteOutcome(null, cateringEvent, QuoteRefusal.InvalidLine, problem);
                return false;
            }

            if (cateringEvent.ManageTokenHash.Length == 0)
            {
                var (token, hash) = ManageTokens.Issue();
                cateringEvent.ManageTokenHash = hash;
                cateringEvent.ProtectedManageToken = emails.Protect(token);
            }

            // A deposit asked for against the old Version must not confirm the new one.
            await ExpirePendingAsync(cateringEvent.DepositPaymentId, cancellation);
            cateringEvent.DepositPaymentId = null;
            cateringEvent.Status = CateringStatus.Quoted;
            var version = await AddVersionAsync(cateringEvent, lines!, note, cancellation);
            outcome = new QuoteOutcome(version, cateringEvent, null);
            return true;
        }, ct);

        if (outcome!.Version is { } sent)
        {
            await emails.SendQuoteAsync(outcome.Event!, sent, ct);
        }

        return outcome;
    }

    /// <summary>R41: a new guest count re-prices the latest Version at the agreed unit prices; the Deposit is kept.</summary>
    public async Task<QuoteVersion> RepriceForGuestsAsync(CateringEvent cateringEvent, QuoteVersion latest, int guests, CancellationToken ct)
    {
        var currency = await settings.CurrencyAsync(ct);
        var position = 0;
        var lines = latest.Lines.OrderBy(l => l.Position).Select(l =>
        {
            var quantity = l.Kind == SaleLineKind.CateringPackage ? guests : l.Quantity;
            var unitCost = l.CostSnapshot is { } cost && l.Quantity > 0 ? cost / l.Quantity : (decimal?)null;
            return SalesPricing.Line(position++, l.Kind, l.ItemId, l.Name, quantity, l.UnitGross, l.VatRatePercent, unitCost, currency);
        }).ToList();
        cateringEvent.Guests = guests;
        return await AddVersionAsync(cateringEvent, lines, latest.Note, ct);
    }

    public Task<CateringEvent?> LockAsync(Guid eventId, CancellationToken ct) =>
        db.CateringEvents.FromSql($"SELECT * FROM catering_events WHERE id = {eventId} FOR UPDATE").SingleOrDefaultAsync(ct);

    public Task<QuoteVersion?> LatestAsync(Guid eventId, CancellationToken ct) =>
        db.QuoteVersions.Where(v => v.EventId == eventId).OrderByDescending(v => v.Number).FirstOrDefaultAsync(ct);

    /// <summary>Withdraws a payment request that has not been paid; an approved one is left alone.</summary>
    public async Task ExpirePendingAsync(Guid? paymentId, CancellationToken ct)
    {
        if (paymentId is { } pending)
        {
            await db.Payments.Where(p => p.Id == pending && p.Status == Payments.PaymentStatus.Pending)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, Payments.PaymentStatus.Expired), ct);
        }
    }

    private async Task<QuoteVersion> AddVersionAsync(CateringEvent cateringEvent, IReadOnlyList<SaleLine> lines, string note, CancellationToken ct)
    {
        var number = await db.QuoteVersions.Where(v => v.EventId == cateringEvent.Id).MaxAsync(v => (int?)v.Number, ct) ?? 0;
        var now = time.GetUtcNow();
        var version = new QuoteVersion
        {
            EventId = cateringEvent.Id,
            Number = number + 1,
            Guests = cateringEvent.Guests,
            Note = note,
            SentAt = now,
            ExpiresAt = CateringRules.QuoteExpiresAt(now, cateringEvent.StartsAt),
        };
        version.AddLines(lines);
        db.QuoteVersions.Add(version);
        await db.SaveChangesAsync(ct);
        return version;
    }

    private async Task<(IReadOnlyList<SaleLine>? Lines, string? Problem)> PriceAsync(IReadOnlyList<QuoteLineRequest> requested, CancellationToken ct)
    {
        if (requested.Count is 0 or > 30)
        {
            return (null, "A quote has between 1 and 30 lines.");
        }

        var currency = await settings.CurrencyAsync(ct);
        var rates = await db.VatCategories.AsNoTracking().ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);
        var packageIds = requested.Where(r => r.PackageId is not null).Select(r => r.PackageId!.Value).ToList();
        var packages = await db.CateringPackages.AsNoTracking().Where(p => packageIds.Contains(p.Id) && !p.IsArchived).ToDictionaryAsync(p => p.Id, ct);
        var dishCosts = await costs.OnAsync([.. packages.Values.SelectMany(p => p.DishIds).Distinct()], await clock.TodayAsync(ct), ct);

        var lines = new List<SaleLine>();
        foreach (var r in requested)
        {
            if (r.Quantity is < 1 or > 1000)
            {
                return (null, "Each line needs a quantity between 1 and 1,000.");
            }

            if (r.PackageId is { } packageId)
            {
                if (!packages.TryGetValue(packageId, out var package))
                {
                    return (null, "One of the packages does not exist or is no longer offered.");
                }

                // A Package is costed only when every Dish in it has a Recipe; a partial cost would flatter the margin.
                decimal? unitCost = package.DishIds.Count > 0 && package.DishIds.All(dishCosts.ContainsKey) ? package.DishIds.Sum(d => dishCosts[d].Amount) : null;
                lines.Add(SalesPricing.Line(lines.Count, SaleLineKind.CateringPackage, package.Id, package.Name.En, r.Quantity, package.PricePerGuest, rates[package.VatCategoryCode], unitCost, currency));
            }
            else
            {
                if (string.IsNullOrWhiteSpace(r.Name) || r.Name.Length > 160 || r.UnitGross is not (> 0 and <= 100_000) || r.VatCategory is null || !rates.TryGetValue(r.VatCategory, out var rate))
                {
                    return (null, "A line without a package needs a name, a price and a VAT category.");
                }

                lines.Add(SalesPricing.Line(lines.Count, SaleLineKind.Extra, null, r.Name.Trim(), r.Quantity, r.UnitGross.Value, rate, null, currency));
            }
        }

        return (lines, null);
    }
}
