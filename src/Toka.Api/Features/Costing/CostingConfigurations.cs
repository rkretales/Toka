using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Toka.Api.Features.Costing;

internal sealed class IngredientConfiguration : IEntityTypeConfiguration<Ingredient>
{
    public void Configure(EntityTypeBuilder<Ingredient> builder)
    {
        builder.ToTable("ingredients", t => t.HasCheckConstraint("ck_ingredients_yield", "yield_percent > 0 AND yield_percent <= 100"));
        builder.Property(i => i.Name).HasMaxLength(120);
        builder.Property(i => i.Unit).HasConversion<string>().HasMaxLength(16);
        builder.Property(i => i.YieldPercent).HasPrecision(5, 2);
    }
}

internal sealed class IngredientPriceConfiguration : IEntityTypeConfiguration<IngredientPrice>
{
    public void Configure(EntityTypeBuilder<IngredientPrice> builder)
    {
        builder.ToTable("ingredient_prices", t => t.HasCheckConstraint("ck_ingredient_prices_price", "price_per_unit >= 0"));
        builder.Property(p => p.PricePerUnit).HasPrecision(12, 4);
        builder.HasIndex(p => new { p.IngredientId, p.EffectiveFrom }).IsUnique();
        builder.HasOne<Ingredient>().WithMany().HasForeignKey(p => p.IngredientId).OnDelete(DeleteBehavior.Cascade);
    }
}
