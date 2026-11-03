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

    public const int NotesLength = 2000;
    public const int PreferencesLength = 500;
    public const string AnonymisedName = "Anonymised guest";

    /// <summary>R30: takes in a duplicate profile; nothing staff learnt about either is lost.</summary>
    public void Absorb(GuestProfile duplicate)
    {
        Allergies |= duplicate.Allergies;
        Tags |= duplicate.Tags;
        Notes = Join(Notes, duplicate.Notes, NotesLength);
        Preferences = Join(Preferences, duplicate.Preferences, PreferencesLength);
        MarketingConsentAt ??= duplicate.MarketingConsentAt;
        Phone = Phone.Length > 0 ? Phone : duplicate.Phone;
    }

    /// <summary>ADR 0007: the person can no longer be identified from the profile.</summary>
    public void Anonymise(DateTimeOffset now)
    {
        Name = AnonymisedName;
        Email = null;
        Phone = "";
        Allergies = Allergens.None;
        Preferences = "";
        Notes = "";
        Tags = GuestTags.None;
        MarketingConsentAt = null;
        AnonymisedAt = now;
    }

    private static string Join(string first, string second, int maxLength)
    {
        var joined = string.Join("\n", new[] { first, second }.Where(s => s.Length > 0));
        return joined.Length <= maxLength ? joined : joined[..maxLength];
    }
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
        builder.Property(g => g.Preferences).HasMaxLength(GuestProfile.PreferencesLength);
        builder.Property(g => g.Notes).HasMaxLength(GuestProfile.NotesLength);
    }
}
