using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Features.Menu;

namespace Toka.Api.Features.Guests;

/// <summary>Tags staff set. Regular is not stored: it is earned by visits (R28).</summary>
[Flags]
public enum GuestTags
{
    None = 0,
    Vip = 1,
    Press = 2,
}

/// <summary>Everything the restaurant keeps about one Guest, identified by normalised email (R27).</summary>
public sealed class GuestProfile
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>Trimmed and lower-cased; null once the Guest is anonymised.</summary>
    public string? Email { get; set; }

    public required string Name { get; set; }

    public string Phone { get; set; } = "";

    public string Language { get; set; } = "en";

    public Allergens Allergies { get; set; }

    public string Preferences { get; set; } = "";

    public string Notes { get; set; } = "";

    public GuestTags Tags { get; set; }

    public DateTimeOffset? MarketingConsentAt { get; set; }

    public DateTimeOffset CreatedAt { get; init; }

    public DateTimeOffset? AnonymisedAt { get; set; }

    public static string Normalise(string email) => email.Trim().ToLowerInvariant();
}

internal sealed class GuestProfileConfiguration : IEntityTypeConfiguration<GuestProfile>
{
    public void Configure(EntityTypeBuilder<GuestProfile> builder)
    {
        builder.ToTable("guests");
        builder.Property(g => g.Email).HasMaxLength(254);
        builder.HasIndex(g => g.Email).IsUnique();
        builder.Property(g => g.Name).HasMaxLength(120);
        builder.Property(g => g.Phone).HasMaxLength(40);
        builder.Property(g => g.Language).HasMaxLength(2);
        builder.Property(g => g.Preferences).HasMaxLength(500);
        builder.Property(g => g.Notes).HasMaxLength(2000);
    }
}
