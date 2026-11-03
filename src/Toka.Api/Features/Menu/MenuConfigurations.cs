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
        builder.Property(d => d.TargetFoodCostPercent).HasPrecision(5, 2);
        builder.Property(d => d.VatCategoryCode).HasMaxLength(32);
        builder.HasOne<MenuSection>().WithMany().HasForeignKey(d => d.SectionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<VatCategory>().WithMany().HasForeignKey(d => d.VatCategoryCode).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class SetMenuConfiguration : IEntityTypeConfiguration<SetMenu>
{
    public void Configure(EntityTypeBuilder<SetMenu> builder)
    {
        builder.ToTable("set_menus", t => t.HasCheckConstraint("ck_set_menus_gross_price", "gross_price_per_guest > 0"));
        builder.ComplexProperty(s => s.Name, name => name.MapLocalized("name", 120));
        builder.ComplexProperty(s => s.Description, description => description.MapLocalized("description", 600));
        builder.Property(s => s.Kind).HasConversion<string>().HasMaxLength(16);
        builder.Property(s => s.GrossPricePerGuest).HasPrecision(10, 2);
        builder.Property(s => s.VatCategoryCode).HasMaxLength(32);
        builder.HasOne<VatCategory>().WithMany().HasForeignKey(s => s.VatCategoryCode).OnDelete(DeleteBehavior.Restrict);

        // Courses belong to their Set Menu: loaded with it, replaced with it.
        builder.OwnsMany(s => s.Courses, course =>
        {
            course.ToTable("set_menu_courses");
            course.WithOwner().HasForeignKey("SetMenuId");
            course.HasKey("SetMenuId", nameof(Course.Position));
            course.Property(c => c.Position).ValueGeneratedNever();
            course.HasOne<Dish>().WithMany().HasForeignKey(c => c.DishId).OnDelete(DeleteBehavior.Restrict);
            course.OwnsOne(c => c.CourseName, name =>
            {
                name.Property(t => t.En).HasColumnName("course_name_en").HasMaxLength(60);
                name.Property(t => t.Ja).HasColumnName("course_name_ja").HasMaxLength(60);
            });
        });
        builder.Navigation(s => s.Courses).HasField("_courses").UsePropertyAccessMode(PropertyAccessMode.Field).AutoInclude();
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
