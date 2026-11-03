using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Toka.Api.Features.Sales;

internal static class SaleLineMapping
{
    /// <summary>Maps Sale Lines owned by a Bill, Order or Quote to their own table with the same columns.</summary>
    public static void MapSaleLines<TOwner>(this OwnedNavigationBuilder<TOwner, SaleLine> line, string table, string ownerKey)
        where TOwner : class
    {
        line.ToTable(table);
        line.WithOwner().HasForeignKey(ownerKey);
        line.HasKey(ownerKey, nameof(SaleLine.Position));
        line.Property(l => l.Position).ValueGeneratedNever();
        line.Property(l => l.Kind).HasConversion<string>().HasMaxLength(20);
        line.Property(l => l.Name).HasMaxLength(160);
        line.Property(l => l.UnitGross).HasPrecision(10, 2);
        line.Property(l => l.Gross).HasPrecision(12, 2);
        line.Property(l => l.Net).HasPrecision(12, 2);
        line.Property(l => l.Vat).HasPrecision(12, 2);
        line.Property(l => l.VatRatePercent).HasPrecision(5, 2);
        line.Property(l => l.CostSnapshot).HasPrecision(12, 2);
        line.HasIndex(l => l.ItemId);
    }
}
