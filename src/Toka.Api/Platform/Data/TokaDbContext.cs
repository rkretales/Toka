using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;

namespace Toka.Api.Platform.Data;

public sealed class TokaDbContext(DbContextOptions<TokaDbContext> options)
    : IdentityDbContext<StaffUser, IdentityRole<Guid>, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    public DbSet<RestaurantSettings> RestaurantSettings => Set<RestaurantSettings>();

    public DbSet<VatCategory> VatCategories => Set<VatCategory>();

    public DbSet<MenuSection> MenuSections => Set<MenuSection>();

    public DbSet<Dish> Dishes => Set<Dish>();

    public DbSet<SetMenu> SetMenus => Set<SetMenu>();

    public DbSet<Ingredient> Ingredients => Set<Ingredient>();

    public DbSet<IngredientPrice> IngredientPrices => Set<IngredientPrice>();

    public DbSet<PrepRecipe> PrepRecipes => Set<PrepRecipe>();

    public DbSet<DishRecipe> DishRecipes => Set<DishRecipe>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfigurationsFromAssembly(typeof(TokaDbContext).Assembly);
    }
}
