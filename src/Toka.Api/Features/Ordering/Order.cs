using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Features.Sales;

namespace Toka.Api.Features.Ordering;

public enum OrderStatus
{
    PendingPayment,
    Placed,
    Accepted,
    Preparing,
    Ready,
    OutForDelivery,
    Completed,
    Rejected,
    Lapsed,
}

/// <summary>A Guest's paid request for Dishes by Delivery or Takeaway (R32–R37).</summary>
public sealed class Order
{
    private readonly List<SaleLine> _lines = [];

    /// <summary>Statuses that take a place in their Fulfilment Slot.</summary>
    public static readonly OrderStatus[] Holding =
        [OrderStatus.PendingPayment, OrderStatus.Placed, OrderStatus.Accepted, OrderStatus.Preparing, OrderStatus.Ready, OrderStatus.OutForDelivery, OrderStatus.Completed];

    /// <summary>Whether an Order takes a place in its slot at a moment: unpaid Orders stop counting when their payment window ends.</summary>
    public static Expression<Func<Order, bool>> HoldsSlotPlace(DateTimeOffset now) =>
        o => Holding.Contains(o.Status) && (o.Status != OrderStatus.PendingPayment || o.PaymentDueBy > now);

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required string Reference { get; init; }

    public FulfilmentMethod Method { get; init; }

    public OrderStatus Status { get; set; }

    public DateTimeOffset SlotStartsAt { get; init; }

    public Guid? GuestId { get; set; }

    public required string GuestName { get; set; }

    public required string GuestEmail { get; set; }

    public string GuestPhone { get; set; } = "";

    public string Street { get; set; } = "";

    public string Postcode { get; set; } = "";

    public double? DistanceKm { get; init; }

    public string Notes { get; set; } = "";

    public bool AgeConfirmed { get; init; }

    public decimal Gross { get; private set; }

    public decimal Net { get; private set; }

    public decimal Vat { get; private set; }

    public Guid? PaymentId { get; set; }

    public DateTimeOffset? PaymentDueBy { get; set; }

    /// <summary>The client's Idempotency-Key and a hash of the request it came with (R36).</summary>
    public required string IdempotencyKey { get; init; }

    public required string RequestHash { get; init; }

    public string TrackingTokenHash { get; set; } = "";

    /// <summary>The tracking token, encrypted, so a retried submission can hand the same link back (R36).</summary>
    public string ProtectedTrackingToken { get; set; } = "";

    public DateTimeOffset CreatedAt { get; init; }

    public DateTimeOffset? PlacedAt { get; set; }

    public IReadOnlyList<SaleLine> Lines => _lines;

    public void AddLines(IEnumerable<SaleLine> lines)
    {
        _lines.AddRange(lines);
        Gross = _lines.Sum(l => l.Gross);
        Net = _lines.Sum(l => l.Net);
        Vat = _lines.Sum(l => l.Vat);
    }
}

/// <summary>A Fulfilment Slot row that orders lock while they count places (as Counter Seatings do).</summary>
public sealed class OrderSlot
{
    public DateTimeOffset StartsAt { get; init; }
}

internal sealed class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> builder)
    {
        builder.ToTable("orders");
        builder.Property(o => o.Reference).HasMaxLength(12);
        builder.HasIndex(o => o.Reference).IsUnique();
        builder.Property(o => o.Method).HasConversion<string>().HasMaxLength(16);
        builder.Property(o => o.Status).HasConversion<string>().HasMaxLength(16);
        builder.HasIndex(o => o.SlotStartsAt);
        // The sweep looks for unpaid orders every minute; only a handful are ever pending.
        builder.HasIndex(o => o.PaymentDueBy).HasFilter("status = 'PendingPayment'");
        builder.HasIndex(o => o.GuestId);
        builder.HasOne<Guests.GuestProfile>().WithMany().HasForeignKey(o => o.GuestId).OnDelete(DeleteBehavior.SetNull);
        builder.Property(o => o.GuestName).HasMaxLength(120);
        builder.Property(o => o.GuestEmail).HasMaxLength(254);
        builder.Property(o => o.GuestPhone).HasMaxLength(40);
        builder.Property(o => o.Street).HasMaxLength(200);
        builder.Property(o => o.Postcode).HasMaxLength(12);
        builder.Property(o => o.Notes).HasMaxLength(500);
        builder.Property(o => o.Gross).HasPrecision(12, 2);
        builder.Property(o => o.Net).HasPrecision(12, 2);
        builder.Property(o => o.Vat).HasPrecision(12, 2);
        builder.Property(o => o.IdempotencyKey).HasMaxLength(64);
        builder.HasIndex(o => o.IdempotencyKey).IsUnique();
        builder.Property(o => o.RequestHash).HasMaxLength(64);
        builder.Property(o => o.TrackingTokenHash).HasMaxLength(64);
        builder.Property(o => o.ProtectedTrackingToken).HasMaxLength(512);
        builder.HasIndex(o => o.TrackingTokenHash).IsUnique();
        builder.OwnsMany(o => o.Lines, line => line.MapSaleLines("order_lines", "OrderId"));
        builder.Navigation(o => o.Lines).HasField("_lines").UsePropertyAccessMode(PropertyAccessMode.Field).AutoInclude();
    }
}

internal sealed class OrderSlotConfiguration : IEntityTypeConfiguration<OrderSlot>
{
    public void Configure(EntityTypeBuilder<OrderSlot> builder)
    {
        builder.ToTable("order_slots");
        builder.HasKey(s => s.StartsAt);
    }
}
