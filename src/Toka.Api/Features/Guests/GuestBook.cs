using Microsoft.EntityFrameworkCore;
using Npgsql;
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
    /// <summary>Finds or creates the profile for this email and records what the guest just told us. Call inside the caller's transaction.</summary>
    public async Task<Guid?> AttachAsync(GuestContact contact, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(contact.Email))
        {
            return null; // a Walk-in without contact details stays anonymous
        }

        var email = GuestProfile.Normalise(contact.Email);
        var profile = await db.Guests.SingleOrDefaultAsync(g => g.Email == email, ct);
        if (profile is null)
        {
            profile = new GuestProfile { Email = email, Name = contact.Name, CreatedAt = time.GetUtcNow() };
            db.Guests.Add(profile);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // Two first bookings for the same new guest at once: the other one created the profile.
                db.Entry(profile).State = EntityState.Detached;
                profile = await db.Guests.SingleAsync(g => g.Email == email, ct);
            }
        }

        profile.Name = contact.Name;
        profile.Phone = string.IsNullOrWhiteSpace(contact.Phone) ? profile.Phone : contact.Phone;
        profile.Language = contact.Language;
        profile.Allergies |= contact.Allergies;
        if (contact.MarketingConsent && profile.MarketingConsentAt is null)
        {
            profile.MarketingConsentAt = time.GetUtcNow();
        }

        await db.SaveChangesAsync(ct);
        return profile.Id;
    }
}
