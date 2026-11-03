using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Features.Settings;

namespace Toka.Api.Features.Menu;

internal sealed class MenuSectionConfiguration : IEntityTypeConfiguration<MenuSection>
{
    public void Configure(EntityTypeBuilder<MenuSection> builder)
    {
        builder.ToTable("menu_sections");
        builder.ComplexProperty(s => s.Name, name => name.MapLocalized("name", 80));
        builder.Property(s => s.Kind).HasConversion<string>().HasMaxLength(16);
    }
}

internal sealed class DishConfiguration : IEntityTypeConfiguration<Dish>
{
    public void Configure(EntityTypeBuilder<Dish> builder)
    {
        builder.ToTable("dishes", t => t.HasCheckConstraint("ck_dishes_gross_price", "gross_price > 0"));
        builder.ComplexProperty(d => d.Name, name => name.MapLocalized("name", 120));
        builder.ComplexProperty(d => d.Description, description => description.MapLocalized("description", 600));
        builder.Property(d => d.GrossPrice).HasPrecision(10, 2);
        builder.Property(d => d.VatCategoryCode).HasMaxLength(32);
        builder.HasOne<MenuSection>().WithMany().HasForeignKey(d => d.SectionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<VatCategory>().WithMany().HasForeignKey(d => d.VatCategoryCode).OnDelete(DeleteBehavior.Restrict);
    }
}

internal static class LocalizedTextMapping
{
    public static void MapLocalized(this ComplexPropertyBuilder<LocalizedText> text, string column, int maxLength)
    {
        text.Property(t => t.En).HasColumnName($"{column}_en").HasMaxLength(maxLength);
        text.Property(t => t.Ja).HasColumnName($"{column}_ja").HasMaxLength(maxLength);
    }
}
