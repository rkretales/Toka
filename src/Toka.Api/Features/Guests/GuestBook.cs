using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Guests;

/// <summary>What a sale or booking knows about the guest, used to find or start their profile.</summary>
public sealed record GuestContact(string Email, string Name, string Phone, string Language, Allergens Allergies, bool MarketingConsent);

/// <summary>
/// Attaches Bookings, Orders and Catering Events to Guest Profiles by normalised email (R27).
/// Allergies the guest declares are added to the profile, so later visits are prepared for them (R29).
/// </summary>
public sealed class GuestBook(TokaDbContext db, TimeProvider time)
{
    /// <summary>
    /// Finds or creates the profile for this email and records what the guest just told us. Runs
    /// inside the caller's transaction: the insert cannot fail (ON CONFLICT DO NOTHING), and the row
    /// is then locked so a concurrent merge or anonymisation waits for this booking to commit.
    /// </summary>
    public async Task<Guid?> AttachAsync(GuestContact contact, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(contact.Email))
        {
            return null; // a Walk-in without contact details stays anonymous
        }

        var email = GuestProfile.Normalise(contact.Email);
        var now = time.GetUtcNow();
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            INSERT INTO guests (id, email, name, phone, language, allergies, preferences, notes, tags, created_at)
            VALUES ({Guid.CreateVersion7()}, {email}, {contact.Name}, '', {contact.Language}, 0, '', '', 0, {now})
            ON CONFLICT (email) DO NOTHING
            """, ct);
        var profile = await db.Guests.FromSql($"SELECT * FROM guests WHERE email = {email} FOR UPDATE").SingleAsync(ct);

        profile.Name = contact.Name;
        profile.Phone = string.IsNullOrWhiteSpace(contact.Phone) ? profile.Phone : contact.Phone;
        profile.Language = contact.Language;
        profile.Allergies |= contact.Allergies;
        if (contact.MarketingConsent && profile.MarketingConsentAt is null)
        {
            profile.MarketingConsentAt = now;
        }

        await db.SaveChangesAsync(ct);
        return profile.Id;
    }
}
