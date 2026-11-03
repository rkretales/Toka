using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Floor;

/// <summary>The record of what a dine-in party consumed and paid (R25).</summary>
public sealed class Bill
{
    private readonly List<SaleLine> _lines = [];

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid BookingId { get; init; }

    public DateTimeOffset ClosedAt { get; init; }

    public required string PaymentMethod { get; init; }

    public int Covers { get; init; }

    public decimal Gross { get; private set; }

    public decimal Net { get; private set; }

    public decimal Vat { get; private set; }

    public IReadOnlyList<SaleLine> Lines => _lines;

    public void AddLines(IEnumerable<SaleLine> lines)
    {
        _lines.AddRange(lines);
        Gross = _lines.Sum(l => l.Gross);
        Net = _lines.Sum(l => l.Net);
        Vat = _lines.Sum(l => l.Vat);
    }
}

internal sealed class BillConfiguration : IEntityTypeConfiguration<Bill>
{
    public void Configure(EntityTypeBuilder<Bill> builder)
    {
        builder.ToTable("bills");
        builder.HasIndex(b => b.BookingId).IsUnique();
        builder.HasIndex(b => b.ClosedAt);
        builder.HasOne<Booking>().WithMany().HasForeignKey(b => b.BookingId).OnDelete(DeleteBehavior.Restrict);
        builder.Property(b => b.PaymentMethod).HasMaxLength(16);
        builder.Property(b => b.Gross).HasPrecision(12, 2);
        builder.Property(b => b.Net).HasPrecision(12, 2);
        builder.Property(b => b.Vat).HasPrecision(12, 2);
        builder.OwnsMany(b => b.Lines, line => line.MapSaleLines("bill_lines", "BillId"));
        builder.Navigation(b => b.Lines).HasField("_lines").UsePropertyAccessMode(PropertyAccessMode.Field).AutoInclude();
    }
}

public static class BillEndpoints
{
    public sealed record BillItemRequest(Guid? DishId, Guid? SetMenuId, [property: Range(1, 100)] int Quantity);

    public sealed record CloseBillRequest([property: Required, MinLength(1)] BillItemRequest[] Lines, [property: Required, RegularExpression("^(card|cash)$")] string PaymentMethod);

    public sealed record BillLineResponse(SaleLineKind Kind, string Name, int Quantity, Money Gross, Money Net, Money Vat, decimal VatRatePercent, decimal? CostSnapshot);

    public sealed record BillResponse(Guid Id, Guid BookingId, DateTimeOffset ClosedAt, int Covers, string PaymentMethod, IReadOnlyList<BillLineResponse> Lines, IReadOnlyList<VatBreakdown.Rate> Vat, Money Net, Money Gross);

    public static IEndpointRouteBuilder MapBillEndpoints(this IEndpointRouteBuilder routes)
    {
        var bills = routes.MapGroup("/api/staff/bookings/{bookingId:guid}/bill").WithTags("Floor").RequireAuthorization(StaffPolicies.FrontOfHouse);
        bills.MapPost("/", CloseAsync);
        bills.MapGet("/", GetAsync);
        return routes;
    }

    private static async Task<IResult> CloseAsync(
        Guid bookingId, CloseBillRequest request, HttpContext http, TokaDbContext db, SalesPricing pricing, RestaurantClock clock,
        RestaurantSettingsReader settings, IHubContext<FloorHub> hub, TimeProvider time, CancellationToken ct)
    {
        if (request.Lines.Any(l => (l.DishId is null) == (l.SetMenuId is null)))
        {
            return Problems.Validation("lines", "Each line is either a dish or a set menu.");
        }

        var priced = await pricing.PriceAsync([.. request.Lines.Select(l => new SaleItem(l.DishId, l.SetMenuId, l.Quantity))], await clock.TodayAsync(ct), ct);
        if (priced.UnknownItems.Count > 0)
        {
            return Problems.Validation("lines", "A line is for a dish or set menu that is not on the menu.");
        }

        var currency = await settings.CurrencyAsync(ct);
        Bill? bill = null;
        var closed = await db.InTransactionAsync(async (_, cancellation) =>
        {
            bill = null;
            db.ChangeTracker.Clear();
            var booking = await db.Bookings.FromSql($"SELECT * FROM bookings WHERE id = {bookingId} FOR UPDATE").SingleOrDefaultAsync(cancellation);
            if (booking is null || BookingTransitions.Check(booking.Status, BookingStatus.Completed, booking.StartsAt, time.GetUtcNow()) is not null)
            {
                return false;
            }

            var lines = priced.Lines.ToList();
            var net = lines.Sum(l => l.Net);
            if (booking.Area == Area.TatamiRoom && net < BookingRules.TatamiMinimumSpendNet)
            {
                // R25: the room's Minimum Spend is net; the shortfall is charged at the food rate.
                var foodRate = await db.VatCategories.Where(c => c.Code == VatCategory.Food).Select(c => c.RatePercent).SingleAsync(cancellation);
                var shortfallGross = Math.Round((BookingRules.TatamiMinimumSpendNet - net) * (1 + (foodRate / 100m)), 2, MidpointRounding.AwayFromZero);
                lines.Add(SalesPricing.Line(lines.Count + 1, SaleLineKind.MinimumSpend, null, "Minimum spend", 1, shortfallGross, foodRate, unitCost: null, currency));
            }

            bill = new Bill { BookingId = booking.Id, ClosedAt = time.GetUtcNow(), PaymentMethod = request.PaymentMethod, Covers = booking.PartySize };
            bill.AddLines(lines);
            db.Bills.Add(bill);
            booking.Status = BookingStatus.Completed;
            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);

        if (!closed || bill is null)
        {
            return Problems.Conflict("bill.not_closable", "Only a seated party's bill can be closed, and only once.");
        }

        await FloorEndpoints.FloorChanged(hub, ct);
        return TypedResults.Created((string?)null, ToResponse(bill, currency, http.User.IsInRole(StaffRoles.Manager)));
    }

    private static async Task<IResult> GetAsync(Guid bookingId, HttpContext http, TokaDbContext db, RestaurantSettingsReader settings, CancellationToken ct)
    {
        var bill = await db.Bills.AsNoTracking().SingleOrDefaultAsync(b => b.BookingId == bookingId, ct);
        return bill is null
            ? Problems.NotFound("bill.not_found", "This booking has no bill yet.")
            : TypedResults.Ok(ToResponse(bill, await settings.CurrencyAsync(ct), http.User.IsInRole(StaffRoles.Manager)));
    }

    /// <summary>Costs are Manager-only: Hosts close bills but see no cost or margin figures.</summary>
    private static BillResponse ToResponse(Bill bill, string currency, bool showCosts)
    {
        Money M(decimal amount) => new(amount, currency);
        var breakdown = VatBreakdown.Of([.. bill.Lines.Select(l => new VatLine(M(l.Net), M(l.Vat), M(l.Gross), l.VatRatePercent))], currency);
        return new BillResponse(bill.Id, bill.BookingId, bill.ClosedAt, bill.Covers, bill.PaymentMethod,
            [.. bill.Lines.Select(l => new BillLineResponse(l.Kind, l.Name, l.Quantity, M(l.Gross), M(l.Net), M(l.Vat), l.VatRatePercent, showCosts ? l.CostSnapshot : null))],
            breakdown.Rates, M(bill.Net), M(bill.Gross));
    }
}
