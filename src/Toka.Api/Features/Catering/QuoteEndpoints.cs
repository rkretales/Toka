using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Catering;

/// <summary>Quotes: the Manager sends Versions; the client opens the latest by its Manage Link and accepts it with the Deposit.</summary>
public static class QuoteEndpoints
{
    public sealed record QuoteLineDto(Guid? PackageId, string? Name, int Quantity, decimal? UnitGross, string? VatCategory);

    public sealed record SendQuoteRequest([property: Required] QuoteLineDto[] Lines, [property: StringLength(1000)] string? Note);

    public sealed record SentQuote(int Number, Money Total);

    public sealed record GuestLine(string Name, int Quantity, Money UnitPrice, Money Gross);

    public sealed record GuestVersion(int Number, int Guests, IReadOnlyList<GuestLine> Lines, Money Total, Money Vat, string Note, DateTimeOffset ExpiresAt);

    public sealed record QuoteView(
        string Reference,
        CateringStatus Status,
        DateOnly EventDate,
        string StartTime,
        int Guests,
        string Address,
        string GuestName,
        string Language,
        GuestVersion Version,
        Money Deposit,
        Money DepositPaid,
        Money BalancePaid,
        Money Balance,
        DateOnly BalanceDueOn,
        bool CanAccept,
        bool CanPayBalance,
        bool CanChangeGuests,
        bool CanCancel,
        Money RefundIfCancelled);

    public sealed record PaymentDue(Guid PaymentId, Money Amount);

    public sealed record GuestsRequest([property: Range(1, 10_000)] int Guests);

    public sealed record Cancelled(Money Refunded);

    public sealed record StatusRequest(CateringStatus Status);

    /// <summary>The Version the client is looking at: only the latest can be accepted (R39).</summary>
    public sealed record AcceptRequest([property: Range(1, 1000)] int Version);

    public sealed record StaffLine(string Name, SaleLineKind Kind, int Quantity, Money UnitGross, Money Gross, Money Net, decimal VatRatePercent, Money? Cost);

    public sealed record StaffVersion(int Number, int Guests, DateTimeOffset SentAt, DateTimeOffset ExpiresAt, Money Gross, Money Net, Money Vat, Money? Cost, decimal? FoodCostPercent, string Note, IReadOnlyList<StaffLine> Lines);

    public sealed record StaffDetail(
        Guid Id,
        string Reference,
        CateringStatus Status,
        DateOnly EventDate,
        string StartTime,
        int Guests,
        string Address,
        Guid? PackageId,
        string GuestName,
        string GuestEmail,
        string GuestPhone,
        Guid? GuestId,
        string Message,
        Money DepositPaid,
        Money BalancePaid,
        Money Refunded,
        DateOnly BalanceDueOn,
        IReadOnlyList<StaffVersion> Versions);

    public static IEndpointRouteBuilder MapQuoteEndpoints(this IEndpointRouteBuilder routes)
    {
        var guest = routes.MapGroup("/api/catering/quotes/{token}").WithTags("Catering").AllowAnonymous();
        guest.MapGet("/", ViewAsync);
        guest.MapPost("/accept", AcceptAsync);
        guest.MapPost("/balance", BalanceAsync);
        guest.MapPatch("/", ChangeGuestsAsync);
        guest.MapDelete("/", CancelAsync);

        var staff = routes.MapGroup("/api/staff/catering/{id:guid}").WithTags("Catering").RequireAuthorization(StaffPolicies.Manage);
        staff.MapGet("/", DetailAsync);
        staff.MapPost("/quotes", SendAsync);
        staff.MapPost("/status", MoveAsync);
        return routes;
    }

    private static async Task<IResult> SendAsync(Guid id, SendQuoteRequest request, CateringQuotes quotes, RestaurantSettingsReader settings, CancellationToken ct)
    {
        if (request.Lines.Any(l => l is null))
        {
            return Problems.Validation("lines", "A quote line cannot be empty.");
        }

        var outcome = await quotes.SendAsync(id, [.. request.Lines.Select(l => new QuoteLineRequest(l.PackageId, l.Name, l.Quantity, l.UnitGross, l.VatCategory))], request.Note?.Trim() ?? "", ct);
        return outcome.Refusal switch
        {
            null => TypedResults.Created((string?)null, new SentQuote(outcome.Version!.Number, new Money(outcome.Version.Gross, await settings.CurrencyAsync(ct)))),
            QuoteRefusal.NotFound => NotFound(),
            QuoteRefusal.WrongStatus => Problems.Conflict("catering.not_quotable", "This event is past quoting; change the guest count instead."),
            QuoteRefusal.TooLate => Problems.Conflict("catering.too_late_to_quote", $"Quotes go out until {CateringRules.GuestChangesCloseBefore.TotalHours:0} hours before the event."),
            QuoteRefusal.Anonymised => Problems.Conflict("catering.anonymised", "This client was anonymised; there is no one to send a quote to."),
            _ => Problems.Validation("lines", outcome.Problem!),
        };
    }

    private static async Task<IResult> ViewAsync(string token, TokaDbContext db, CateringQuotes quotes, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        var cateringEvent = await FindAsync(db, time, token, ct);
        var latest = cateringEvent is null ? null : await quotes.LatestAsync(cateringEvent.Id, ct);
        if (cateringEvent is null || latest is null)
        {
            return NotFound();
        }

        return TypedResults.Ok(ToView(cateringEvent, latest, await settings.CurrencyAsync(ct), time.GetUtcNow()));
    }

    /// <summary>Accepting asks for the Deposit; the Event is Confirmed when that payment is approved (R40).</summary>
    private static async Task<IResult> AcceptAsync(string token, AcceptRequest request, TokaDbContext db, CateringQuotes quotes, IPaymentProvider payments, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        var found = await FindAsync(db, time, token, ct);
        if (found is null)
        {
            return NotFound();
        }

        IResult? result = null;
        var currency = await settings.CurrencyAsync(ct);
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            var cateringEvent = (await quotes.LockAsync(found.Id, cancellation))!;
            var latest = (await quotes.LatestAsync(cateringEvent.Id, cancellation))!;
            var status = EffectiveStatus(cateringEvent, latest, time.GetUtcNow());
            if (latest.Number != request.Version)
            {
                result = Problems.Conflict("catering.quote_changed", "We have sent a newer version of this quote. Please review it before accepting.");
                return false;
            }

            if (status == CateringStatus.Expired)
            {
                result = Problems.Conflict("catering.quote_expired", "This quote has expired. Please ask us for a new one.");
                return false;
            }

            if (status != CateringStatus.Quoted)
            {
                result = Problems.Conflict("catering.not_acceptable", "This quote has already been answered.");
                return false;
            }

            var deposit = CateringRules.Deposit(latest.Gross);
            var pending = cateringEvent.DepositPaymentId is { } id
                ? await db.Payments.SingleOrDefaultAsync(p => p.Id == id && p.Status == PaymentStatus.Pending && p.Amount == deposit, cancellation)
                : null;
            if (pending is null)
            {
                await quotes.ExpirePendingAsync(cateringEvent.DepositPaymentId, cancellation);
                pending = await payments.RequestAsync(PaymentPurpose.CateringDeposit, cateringEvent.Id, deposit, $"Catering deposit {cateringEvent.Reference}", cancellation);
                cateringEvent.DepositPaymentId = pending.Id;
                await db.SaveChangesAsync(cancellation);
            }

            result = TypedResults.Ok(new PaymentDue(pending.Id, new Money(pending.Amount, currency)));
            return true;
        }, ct);
        return result!;
    }

    private static async Task<IResult> BalanceAsync(string token, TokaDbContext db, CateringChanges changes, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        if (await FindAsync(db, time, token, ct) is not { } found)
        {
            return NotFound();
        }

        var outcome = await changes.RequestBalanceAsync(found.Id, ct);
        return outcome.Payment is { } payment
            ? TypedResults.Ok(new PaymentDue(payment.Id, new Money(payment.Amount, await settings.CurrencyAsync(ct))))
            : Refused(outcome.Refusal!.Value);
    }

    private static async Task<IResult> ChangeGuestsAsync(string token, GuestsRequest request, TokaDbContext db, CateringChanges changes, CateringQuotes quotes, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        if (await FindAsync(db, time, token, ct) is not { } found)
        {
            return NotFound();
        }

        var outcome = await changes.ChangeGuestsAsync(found.Id, request.Guests, ct);
        if (outcome.Refusal is { } refusal)
        {
            return Refused(refusal);
        }

        var latest = (await quotes.LatestAsync(found.Id, ct))!;
        return TypedResults.Ok(ToView(outcome.Event!, latest, await settings.CurrencyAsync(ct), time.GetUtcNow()));
    }

    private static async Task<IResult> CancelAsync(string token, TokaDbContext db, CateringChanges changes, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        if (await FindAsync(db, time, token, ct) is not { } found)
        {
            return NotFound();
        }

        var outcome = await changes.CancelAsync(found.Id, byStaff: false, ct);
        return outcome.Refusal is { } refusal ? Refused(refusal) : TypedResults.Ok(new Cancelled(new Money(outcome.Refunded, await settings.CurrencyAsync(ct))));
    }

    private static async Task<IResult> MoveAsync(Guid id, StatusRequest request, CateringChanges changes, CancellationToken ct)
    {
        var outcome = request.Status switch
        {
            CateringStatus.Delivered or CateringStatus.Completed => await changes.MoveAsync(id, request.Status, ct),
            CateringStatus.Cancelled => await changes.CancelAsync(id, byStaff: true, ct),
            _ => null,
        };
        return outcome is null ? Problems.Validation("status", "Use delivered, completed or cancelled.")
            : outcome.Refusal is { } refusal ? Refused(refusal)
            : TypedResults.NoContent();
    }

    private static IResult Refused(ChangeRefusal refusal) => refusal switch
    {
        ChangeRefusal.NotFound => NotFound(),
        ChangeRefusal.TooLate => Problems.Conflict("catering.too_late_to_change", $"The guest count can change until {CateringRules.GuestChangesCloseBefore.TotalHours:0} hours before the event. Please call us."),
        ChangeRefusal.GuestCountOutOfRange => Problems.Problem(400, "catering.guest_count", $"Catering is for {CateringRules.MinGuests} to {CateringRules.MaxGuests} guests, and at least the package minimum."),
        ChangeRefusal.ChangeByStaff => Problems.Conflict("catering.change_by_staff", "This quote has more than one package, so we change the numbers for you. Please reply to our email or call us."),
        ChangeRefusal.Started => Problems.Conflict("catering.started", "The event has started, so it can no longer be cancelled here. Please call us."),
        _ => Problems.Conflict("catering.wrong_status", "That is not possible at this stage of the event."),
    };

    private static async Task<IResult> DetailAsync(Guid id, TokaDbContext db, RestaurantSettingsReader settings, TimeProvider time, CancellationToken ct)
    {
        var e = await db.CateringEvents.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
        if (e is null)
        {
            return NotFound();
        }

        var currency = await settings.CurrencyAsync(ct);
        var versions = await db.QuoteVersions.AsNoTracking().Where(v => v.EventId == id).OrderByDescending(v => v.Number).ToListAsync(ct);
        Money M(decimal amount) => new(amount, currency);
        var status = versions.Count == 0 ? e.Status : EffectiveStatus(e, versions[0], time.GetUtcNow());
        return TypedResults.Ok(new StaffDetail(
            e.Id, e.Reference, status, e.EventDate, Time(e.StartTime), e.Guests, e.Address, e.PackageId, e.GuestName, e.GuestEmail, e.GuestPhone, e.GuestId, e.Message,
            M(e.DepositPaid), M(e.BalancePaid), M(e.Refunded), CateringRules.BalanceDueOn(e.EventDate),
            [.. versions.Select(v =>
            {
                // Food cost % only when every line is costed (or is a fee): a missing cost would flatter the margin.
                var costed = v.Lines.Where(l => l.Kind == SaleLineKind.CateringPackage).ToList();
                var cost = costed.Count > 0 && costed.All(l => l.CostSnapshot is not null) ? costed.Sum(l => l.CostSnapshot!.Value) : (decimal?)null;
                var foodNet = costed.Sum(l => l.Net);
                return new StaffVersion(v.Number, v.Guests, v.SentAt, v.ExpiresAt, M(v.Gross), M(v.Net), M(v.Vat), cost is null ? null : M(cost.Value),
                    cost is null || foodNet == 0 ? null : Math.Round(cost.Value / foodNet * 100m, 1, MidpointRounding.AwayFromZero), v.Note,
                    [.. v.Lines.OrderBy(l => l.Position).Select(l => new StaffLine(l.Name, l.Kind, l.Quantity, M(l.UnitGross), M(l.Gross), M(l.Net), l.VatRatePercent, l.CostSnapshot is null ? null : M(l.CostSnapshot.Value)))]);
            })]));
    }

    /// <summary>A Quoted event whose latest Version has passed its expiry reads as Expired before the sweeper records it.</summary>
    internal static CateringStatus EffectiveStatus(CateringEvent e, QuoteVersion latest, DateTimeOffset now) =>
        e.Status == CateringStatus.Quoted && latest.ExpiresAt <= now ? CateringStatus.Expired : e.Status;

    internal static QuoteView ToView(CateringEvent e, QuoteVersion v, string currency, DateTimeOffset now)
    {
        Money M(decimal amount) => new(amount, currency);
        var status = EffectiveStatus(e, v, now);
        var open = status is CateringStatus.Confirmed or CateringStatus.BalancePaid;
        var balance = Math.Max(v.Gross - e.Paid, 0m);
        return new QuoteView(
            e.Reference, status, e.EventDate, Time(e.StartTime), e.Guests, e.Address, e.GuestName, e.Language,
            new GuestVersion(v.Number, v.Guests, [.. v.Lines.OrderBy(l => l.Position).Select(l => new GuestLine(l.Name, l.Quantity, M(l.UnitGross), M(l.Gross)))], M(v.Gross), M(v.Vat), v.Note, v.ExpiresAt),
            M(CateringRules.Deposit(v.Gross)), M(e.DepositPaid), M(e.BalancePaid), M(balance), CateringRules.BalanceDueOn(e.EventDate),
            CanAccept: status == CateringStatus.Quoted,
            CanPayBalance: status == CateringStatus.Confirmed && balance > 0,
            CanChangeGuests: open && CateringRules.CanChangeGuests(e.StartsAt, now) && HasOnePackageForEveryone(e, v),
            CanCancel: CateringTransitions.Allowed(status, CateringStatus.Cancelled) && CateringRules.GuestCanCancel(e.StartsAt, now),
            RefundIfCancelled: M(CateringRules.CancellationRefund(e.DepositPaid, e.BalancePaid, e.StartsAt, now)));
    }

    private static bool HasOnePackageForEveryone(CateringEvent e, QuoteVersion v) =>
        v.Lines.Count(l => l.Kind == SaleLineKind.CateringPackage) == 1 && v.Lines.Single(l => l.Kind == SaleLineKind.CateringPackage).Quantity == e.Guests;

    /// <summary>The Manage Link finds its event until a week after it (ADR 0006).</summary>
    internal static Task<CateringEvent?> FindAsync(TokaDbContext db, TimeProvider time, string token, CancellationToken ct)
    {
        var hash = ManageTokens.Hash(token);
        var openFrom = time.GetUtcNow() - CateringRules.LinkValidAfterEvent;
        return db.CateringEvents.AsNoTracking().SingleOrDefaultAsync(e => e.ManageTokenHash == hash && e.StartsAt > openFrom, ct);
    }

    private static string Time(TimeOnly t) => t.ToString("HH:mm", CultureInfo.InvariantCulture);

    private static IResult NotFound() => Problems.NotFound("catering.not_found", "This catering link is not valid.");
}
