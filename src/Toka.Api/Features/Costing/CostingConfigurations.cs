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

internal sealed class PrepRecipeConfiguration : IEntityTypeConfiguration<PrepRecipe>
{
    public void Configure(EntityTypeBuilder<PrepRecipe> builder)
    {
        builder.ToTable("prep_recipes", t => t.HasCheckConstraint("ck_prep_recipes_output", "output_quantity > 0"));
        builder.Property(p => p.Name).HasMaxLength(120);
        builder.Property(p => p.OutputQuantity).HasPrecision(12, 4);
        builder.Property(p => p.OutputUnit).HasConversion<string>().HasMaxLength(16);
        // R8: Prep Recipes are made from Ingredients only, so their lines never point at a Prep Recipe.
        builder.OwnsMany(p => p.Lines, line => line.MapRecipeLines("prep_recipe_lines", "OwnerPrepRecipeId", allowPrepRecipes: false));
        builder.Navigation(p => p.Lines).HasField("_lines").UsePropertyAccessMode(PropertyAccessMode.Field).AutoInclude();
    }
}

internal sealed class DishRecipeConfiguration : IEntityTypeConfiguration<DishRecipe>
{
    public void Configure(EntityTypeBuilder<DishRecipe> builder)
    {
        builder.ToTable("dish_recipes");
        builder.HasKey(r => r.DishId);
        builder.HasOne<Menu.Dish>().WithOne().HasForeignKey<DishRecipe>(r => r.DishId).OnDelete(DeleteBehavior.Cascade);
        builder.OwnsMany(r => r.Lines, line => line.MapRecipeLines("dish_recipe_lines", "DishId", allowPrepRecipes: true));
        builder.Navigation(r => r.Lines).HasField("_lines").UsePropertyAccessMode(PropertyAccessMode.Field).AutoInclude();
    }
}

internal static class RecipeLineMapping
{
    public static void MapRecipeLines<TOwner>(this OwnedNavigationBuilder<TOwner, RecipeLineEntity> line, string table, string ownerKey, bool allowPrepRecipes)
        where TOwner : class
    {
        line.ToTable(table, t => t.HasCheckConstraint(
            $"ck_{table}_one_source",
            allowPrepRecipes ? "(ingredient_id IS NULL) <> (prep_recipe_id IS NULL)" : "ingredient_id IS NOT NULL AND prep_recipe_id IS NULL"));
        line.WithOwner().HasForeignKey(ownerKey);
        line.HasKey(ownerKey, nameof(RecipeLineEntity.Position));
        line.Property(l => l.Position).ValueGeneratedNever();
        line.Property(l => l.Quantity).HasPrecision(12, 4);
        line.HasOne<Ingredient>().WithMany().HasForeignKey(l => l.IngredientId).OnDelete(DeleteBehavior.Restrict);
        if (allowPrepRecipes)
        {
            line.HasOne<PrepRecipe>().WithMany().HasForeignKey(l => l.PrepRecipeId).OnDelete(DeleteBehavior.Restrict);
        }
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
