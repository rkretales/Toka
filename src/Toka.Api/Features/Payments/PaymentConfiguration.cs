using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Toka.Api.Features.Payments;

internal sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> builder)
    {
        builder.ToTable("payments", t => t.HasCheckConstraint("ck_payments_refund", "refunded_amount >= 0 AND refunded_amount <= amount"));
        builder.Property(p => p.Purpose).HasConversion<string>().HasMaxLength(24);
        builder.Property(p => p.Status).HasConversion<string>().HasMaxLength(16);
        builder.Property(p => p.Currency).HasMaxLength(3).IsFixedLength();
        builder.Property(p => p.Description).HasMaxLength(200);
        builder.Property(p => p.Method).HasMaxLength(16);
        builder.Property(p => p.Amount).HasPrecision(10, 2);
        builder.Property(p => p.RefundedAmount).HasPrecision(10, 2);
        builder.HasIndex(p => new { p.Purpose, p.SubjectId });
    }
}
