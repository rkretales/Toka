using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Toka.Api.Features.Bookings;

internal sealed class ResourceConfiguration : IEntityTypeConfiguration<Resource>
{
    public void Configure(EntityTypeBuilder<Resource> builder)
    {
        builder.ToTable("resources");
        builder.Property(r => r.Code).HasMaxLength(16);
        builder.HasIndex(r => r.Code).IsUnique();
        builder.Property(r => r.Area).HasConversion<string>().HasMaxLength(16);

        // The room itself is reference data: ten Tables (40 seats) and two Tatami Rooms.
        builder.HasData(Floor.Resources);
    }
}

internal sealed class ClosureDayConfiguration : IEntityTypeConfiguration<ClosureDay>
{
    public void Configure(EntityTypeBuilder<ClosureDay> builder)
    {
        builder.ToTable("closures");
        builder.Property(c => c.Service).HasMaxLength(16);
        builder.Property(c => c.Reason).HasMaxLength(200);
        builder.HasIndex(c => new { c.Date, c.Service }).IsUnique().AreNullsDistinct(false);
    }
}

internal sealed class BookingConfiguration : IEntityTypeConfiguration<Booking>
{
    public void Configure(EntityTypeBuilder<Booking> builder)
    {
        builder.ToTable("bookings", t => t.HasCheckConstraint("ck_bookings_party_size", "party_size BETWEEN 1 AND 12"));
        builder.Property(b => b.Reference).HasMaxLength(12);
        builder.HasIndex(b => b.Reference).IsUnique();
        builder.Property(b => b.Area).HasConversion<string>().HasMaxLength(16);
        builder.Property(b => b.Status).HasConversion<string>().HasMaxLength(16);
        builder.Property(b => b.GuestName).HasMaxLength(120);
        builder.Property(b => b.GuestEmail).HasMaxLength(254);
        builder.Property(b => b.GuestPhone).HasMaxLength(40);
        builder.Property(b => b.Language).HasMaxLength(2);
        builder.Property(b => b.Occasion).HasMaxLength(60);
        builder.Property(b => b.DietaryNotes).HasMaxLength(500);
        builder.Property(b => b.SeatingPreference).HasMaxLength(200);
        builder.Property(b => b.Notes).HasMaxLength(1000);
        builder.Property(b => b.DepositDue).HasPrecision(10, 2);
        builder.Property(b => b.DepositPaid).HasPrecision(10, 2);
        builder.HasIndex(b => new { b.Area, b.StartsAt });
        // The floor and the reports ask for a day or a period across every Area.
        builder.HasIndex(b => b.StartsAt);
        // The sweep looks for lapsed deposit holds every minute; only a handful are ever pending.
        builder.HasIndex(b => b.PaymentDueBy).HasFilter("status = 'PendingPayment'");
        builder.HasIndex(b => b.GuestId);
        builder.HasOne<Guests.GuestProfile>().WithMany().HasForeignKey(b => b.GuestId).OnDelete(DeleteBehavior.SetNull);
        builder.Property(b => b.ManageTokenHash).HasMaxLength(64);
        builder.HasIndex(b => b.ManageTokenHash).IsUnique();
    }
}

internal sealed class BookingAssignmentConfiguration : IEntityTypeConfiguration<BookingAssignment>
{
    public void Configure(EntityTypeBuilder<BookingAssignment> builder)
    {
        // The exclusion constraint itself is added in the migration: EF Core cannot model it.
        builder.ToTable("booking_assignments");
        builder.HasKey(a => new { a.BookingId, a.ResourceId });
        builder.HasOne<Booking>().WithMany().HasForeignKey(a => a.BookingId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<Resource>().WithMany().HasForeignKey(a => a.ResourceId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class CounterSeatingConfiguration : IEntityTypeConfiguration<CounterSeating>
{
    public void Configure(EntityTypeBuilder<CounterSeating> builder)
    {
        builder.ToTable("counter_seatings");
        builder.HasKey(s => s.StartsAt);
    }
}
