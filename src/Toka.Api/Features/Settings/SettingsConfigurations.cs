using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Toka.Api.Features.Settings;

internal sealed class RestaurantSettingsConfiguration : IEntityTypeConfiguration<RestaurantSettings>
{
    public void Configure(EntityTypeBuilder<RestaurantSettings> builder)
    {
        builder.ToTable("restaurant_settings", t => t.HasCheckConstraint("ck_restaurant_settings_singleton", "id = 1"));
        builder.Property(s => s.Id).ValueGeneratedNever();
        builder.Property(s => s.Name).HasMaxLength(100);
        builder.Property(s => s.Currency).HasMaxLength(3).IsFixedLength();
        builder.Property(s => s.TimeZone).HasMaxLength(64);
        builder.Property(s => s.FoodTargetPercent).HasPrecision(5, 2).HasDefaultValue(30m);
        builder.Property(s => s.DrinkTargetPercent).HasPrecision(5, 2).HasDefaultValue(25m);

        // Reference data every environment needs, not demo data: shipped with the schema.
        builder.HasData(new RestaurantSettings
        {
            Name = "Tōka",
            Currency = "EUR",
            TimeZone = "Europe/Amsterdam",
            Latitude = Ordering.PostcodeConfiguration.Restaurant.Latitude,
            Longitude = Ordering.PostcodeConfiguration.Restaurant.Longitude,
        });
    }
}

internal sealed class VatCategoryConfiguration : IEntityTypeConfiguration<VatCategory>
{
    public void Configure(EntityTypeBuilder<VatCategory> builder)
    {
        builder.ToTable("vat_categories", t => t.HasCheckConstraint("ck_vat_categories_rate", "rate_percent >= 0 AND rate_percent <= 100"));
        builder.HasKey(c => c.Code);
        builder.Property(c => c.Code).HasMaxLength(32);
        builder.Property(c => c.Name).HasMaxLength(64);
        builder.Property(c => c.RatePercent).HasPrecision(5, 2);

        builder.HasData(
            new VatCategory { Code = VatCategory.Food, Name = "Food", RatePercent = 9m },
            new VatCategory { Code = VatCategory.SoftDrink, Name = "Non-alcoholic drink", RatePercent = 9m },
            new VatCategory { Code = VatCategory.Alcohol, Name = "Alcohol", RatePercent = 21m },
            new VatCategory { Code = VatCategory.DeliveryFee, Name = "Delivery fee", RatePercent = 9m });
    }
}
