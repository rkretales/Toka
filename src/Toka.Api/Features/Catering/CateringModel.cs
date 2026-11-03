using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;

namespace Toka.Api.Features.Catering;

/// <summary>A per-head offer used to build Quotes; its Dishes give the Quote line its Cost Snapshot.</summary>
public sealed class CateringPackage
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required LocalizedText Name { get; set; }

    public required LocalizedText Description { get; set; }

    /// <summary>VAT-inclusive price per guest.</summary>
    public decimal PricePerGuest { get; set; }

    public required string VatCategoryCode { get; set; }

    public int MinGuests { get; set; } = CateringRules.MinGuests;

    /// <summary>The Dishes one guest's share is made of; empty when the package is not costed.</summary>
    public List<Guid> DishIds { get; set; } = [];

    public int SortOrder { get; set; }

    public bool IsArchived { get; set; }
}

/// <summary>
/// One catering occasion from the client's Enquiry to completion (R43). Its Quote is the series of
/// Quote Versions; the guest reaches it through a Manage Link (ADR 0006).
/// </summary>
public sealed class CateringEvent
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>A short code the client can read out on the phone, such as TC-7KQ2MN.</summary>
    public required string Reference { get; init; }

    public CateringStatus Status { get; set; }

    public DateOnly EventDate { get; init; }

    public TimeOnly StartTime { get; init; }

    /// <summary>The event's start as an instant, for the 72-hour and 14-day rules.</summary>
    public DateTimeOffset StartsAt { get; init; }

    public int Guests { get; set; }

    public string Address { get; set; } = "";

    public Guid? PackageId { get; init; }

    public required string GuestName { get; set; }

    public required string GuestEmail { get; set; }

    public string GuestPhone { get; set; } = "";

    public string Language { get; init; } = "en";

    /// <summary>What the client wrote with the Enquiry.</summary>
    public string Message { get; set; } = "";

    public Guid? GuestId { get; set; }

    public string ManageTokenHash { get; set; } = "";

    public string ProtectedManageToken { get; set; } = "";

    public Guid? DepositPaymentId { get; set; }

    public Guid? BalancePaymentId { get; set; }

    public decimal DepositPaid { get; set; }

    public decimal BalancePaid { get; set; }

    public decimal Refunded { get; set; }

    public DateTimeOffset CreatedAt { get; init; }

    public DateTimeOffset? ConfirmedAt { get; set; }

    public DateTimeOffset? CancelledAt { get; set; }

    /// <summary>When the client was reminded that the Balance is due; once is enough.</summary>
    public DateTimeOffset? BalanceReminderSentAt { get; set; }

    public decimal Paid => DepositPaid + BalancePaid;
}

/// <summary>One immutable revision of a Quote: its lines are never edited, a change makes a new Version.</summary>
public sealed class QuoteVersion
{
    private readonly List<SaleLine> _lines = [];

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid EventId { get; init; }

    public int Number { get; init; }

    public int Guests { get; init; }

    public string Note { get; init; } = "";

    public decimal Gross { get; private set; }

    public decimal Net { get; private set; }

    public decimal Vat { get; private set; }

    public DateTimeOffset SentAt { get; init; }

    public DateTimeOffset ExpiresAt { get; init; }

    public IReadOnlyList<SaleLine> Lines => _lines;

    public void AddLines(IEnumerable<SaleLine> lines)
    {
        _lines.AddRange(lines);
        Gross = _lines.Sum(l => l.Gross);
        Net = _lines.Sum(l => l.Net);
        Vat = _lines.Sum(l => l.Vat);
    }
}

internal sealed class CateringPackageConfiguration : IEntityTypeConfiguration<CateringPackage>
{
    public void Configure(EntityTypeBuilder<CateringPackage> builder)
    {
        builder.ToTable("catering_packages", t => t.HasCheckConstraint("ck_catering_packages_price", "price_per_guest > 0"));
        builder.ComplexProperty(p => p.Name, name => name.MapLocalized("name", 120));
        builder.ComplexProperty(p => p.Description, description => description.MapLocalized("description", 600));
        builder.Property(p => p.PricePerGuest).HasPrecision(10, 2);
        builder.Property(p => p.VatCategoryCode).HasMaxLength(32);
        builder.HasOne<VatCategory>().WithMany().HasForeignKey(p => p.VatCategoryCode).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CateringEventConfiguration : IEntityTypeConfiguration<CateringEvent>
{
    public void Configure(EntityTypeBuilder<CateringEvent> builder)
    {
        builder.ToTable("catering_events", t => t.HasCheckConstraint("ck_catering_events_guests", "guests > 0"));
        builder.Property(e => e.Reference).HasMaxLength(12);
        builder.HasIndex(e => e.Reference).IsUnique();
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(16);
        builder.HasIndex(e => new { e.Status, e.EventDate });
        builder.Property(e => e.Address).HasMaxLength(300);
        builder.Property(e => e.GuestName).HasMaxLength(120);
        builder.Property(e => e.GuestEmail).HasMaxLength(254);
        builder.Property(e => e.GuestPhone).HasMaxLength(40);
        builder.Property(e => e.Language).HasMaxLength(2);
        builder.Property(e => e.Message).HasMaxLength(2000);
        builder.Property(e => e.ManageTokenHash).HasMaxLength(64);
        builder.HasIndex(e => e.ManageTokenHash);
        builder.Property(e => e.ProtectedManageToken).HasMaxLength(512);
        builder.Property(e => e.DepositPaid).HasPrecision(12, 2);
        builder.Property(e => e.BalancePaid).HasPrecision(12, 2);
        builder.Property(e => e.Refunded).HasPrecision(12, 2);
        builder.HasIndex(e => e.GuestId);
        builder.HasOne<CateringPackage>().WithMany().HasForeignKey(e => e.PackageId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(e => e.Paid);
    }
}

internal sealed class QuoteVersionConfiguration : IEntityTypeConfiguration<QuoteVersion>
{
    public void Configure(EntityTypeBuilder<QuoteVersion> builder)
    {
        builder.ToTable("quote_versions");
        builder.HasIndex(v => new { v.EventId, v.Number }).IsUnique();
        builder.HasOne<CateringEvent>().WithMany().HasForeignKey(v => v.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.Property(v => v.Note).HasMaxLength(1000);
        builder.Property(v => v.Gross).HasPrecision(12, 2);
        builder.Property(v => v.Net).HasPrecision(12, 2);
        builder.Property(v => v.Vat).HasPrecision(12, 2);
        builder.OwnsMany(v => v.Lines, line => line.MapSaleLines("quote_lines", "QuoteVersionId"));
        builder.Navigation(v => v.Lines).HasField("_lines").UsePropertyAccessMode(PropertyAccessMode.Field).AutoInclude();
    }
}
