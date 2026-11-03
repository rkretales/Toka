using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Costing;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Payments;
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

    public DbSet<Resource> Resources => Set<Resource>();

    public DbSet<ClosureDay> Closures => Set<ClosureDay>();

    public DbSet<Booking> Bookings => Set<Booking>();

    public DbSet<BookingAssignment> BookingAssignments => Set<BookingAssignment>();

    public DbSet<CounterSeating> CounterSeatings => Set<CounterSeating>();

    public DbSet<Payment> Payments => Set<Payment>();

    public DbSet<Features.Floor.WaitlistEntry> Waitlist => Set<Features.Floor.WaitlistEntry>();

    public DbSet<Features.Floor.Bill> Bills => Set<Features.Floor.Bill>();

    public DbSet<Features.Guests.GuestProfile> Guests => Set<Features.Guests.GuestProfile>();

    public DbSet<Features.Ordering.Postcode> Postcodes => Set<Features.Ordering.Postcode>();

    public DbSet<Features.Ordering.Order> Orders => Set<Features.Ordering.Order>();

    public DbSet<Features.Ordering.OrderSlot> OrderSlots => Set<Features.Ordering.OrderSlot>();

    public DbSet<Features.Catering.CateringPackage> CateringPackages => Set<Features.Catering.CateringPackage>();

    public DbSet<Features.Catering.CateringEvent> CateringEvents => Set<Features.Catering.CateringEvent>();

    public DbSet<Features.Catering.QuoteVersion> QuoteVersions => Set<Features.Catering.QuoteVersion>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.HasPostgresExtension("btree_gist");
        builder.ApplyConfigurationsFromAssembly(typeof(TokaDbContext).Assembly);
    }
}
