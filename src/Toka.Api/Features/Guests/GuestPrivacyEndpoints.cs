using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Guests;

/// <summary>Merging duplicates (R30), exporting and anonymising a Guest (R31, ADR 0007). Managers only.</summary>
public static class GuestPrivacyEndpoints
{
    public const string AnonymisedName = "Anonymised guest";

    public sealed record MergeRequest(Guid IntoGuestId);

    public static IEndpointRouteBuilder MapGuestPrivacyEndpoints(this IEndpointRouteBuilder routes)
    {
        var guests = routes.MapGroup("/api/staff/guests/{id:guid}").WithTags("Guests").RequireAuthorization(StaffPolicies.Manage);
        guests.MapPost("/merge", MergeAsync);
        guests.MapGet("/export", ExportAsync);
        guests.MapPost("/anonymise", AnonymiseAsync);
        return routes;
    }

    private static async Task<IResult> MergeAsync(Guid id, MergeRequest request, TokaDbContext db, CancellationToken ct)
    {
        if (id == request.IntoGuestId)
        {
            return Problems.Validation("intoGuestId", "Choose a different profile to merge into.");
        }

        var merged = await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            var source = await db.Guests.SingleOrDefaultAsync(g => g.Id == id && g.AnonymisedAt == null, cancellation);
            var target = await db.Guests.SingleOrDefaultAsync(g => g.Id == request.IntoGuestId && g.AnonymisedAt == null, cancellation);
            if (source is null || target is null)
            {
                return false;
            }

            // Everything staff learnt about either profile survives on the one kept.
            target.Allergies |= source.Allergies;
            target.Tags |= source.Tags;
            target.Notes = string.Join("\n", new[] { target.Notes, source.Notes }.Where(n => n.Length > 0));
            target.Preferences = string.Join("\n", new[] { target.Preferences, source.Preferences }.Where(p => p.Length > 0));
            target.MarketingConsentAt ??= source.MarketingConsentAt;
            target.Phone = target.Phone.Length > 0 ? target.Phone : source.Phone;

            await db.Bookings.Where(b => b.GuestId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(b => b.GuestId, target.Id), cancellation);
            db.Guests.Remove(source);
            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);

        return merged ? TypedResults.NoContent() : GuestEndpoints.NotFound();
    }

    private static async Task<IResult> ExportAsync(Guid id, TokaDbContext db, TimeProvider time, CancellationToken ct)
    {
        var guest = await db.Guests.AsNoTracking().SingleOrDefaultAsync(g => g.Id == id, ct);
        if (guest is null)
        {
            return GuestEndpoints.NotFound();
        }

        var bookings = await db.Bookings.AsNoTracking().Where(b => b.GuestId == id).OrderBy(b => b.StartsAt).ToListAsync(ct);
        var ids = bookings.Select(b => b.Id).ToList();
        var bills = await db.Bills.AsNoTracking().Where(b => ids.Contains(b.BookingId)).ToListAsync(ct);

        return TypedResults.Ok(new
        {
            exportedAt = time.GetUtcNow(),
            profile = new
            {
                guest.Name,
                guest.Email,
                guest.Phone,
                guest.Language,
                allergies = guest.Allergies.ToCodes(),
                guest.Preferences,
                guest.Notes,
                tags = GuestEndpoints.TagCodes(guest.Tags, isRegular: false),
                guest.MarketingConsentAt,
                guest.CreatedAt,
            },
            bookings = bookings.Select(b => new
            {
                b.Reference,
                b.Area,
                b.Status,
                b.StartsAt,
                b.PartySize,
                b.Occasion,
                allergies = b.Allergies.ToCodes(),
                b.DietaryNotes,
                b.SeatingPreference,
                b.Notes,
                b.DepositPaid,
            }),
            bills = bills.Select(b => new { b.ClosedAt, b.Covers, b.Gross, lines = b.Lines.Select(l => new { l.Name, l.Quantity, l.Gross }) }),
        });
    }

    /// <summary>ADR 0007: personal data goes; amounts, dates and Dishes stay, so reports do not change.</summary>
    private static async Task<IResult> AnonymiseAsync(Guid id, TokaDbContext db, TimeProvider time, CancellationToken ct)
    {
        var guest = await db.Guests.SingleOrDefaultAsync(g => g.Id == id, ct);
        if (guest is null)
        {
            return GuestEndpoints.NotFound();
        }

        if (guest.AnonymisedAt is not null)
        {
            return Problems.Conflict("guest.already_anonymised", "This guest has already been anonymised.");
        }

        await db.InTransactionAsync(async (_, cancellation) =>
        {
            await db.Bookings.Where(b => b.GuestId == id).ExecuteUpdateAsync(s => s
                .SetProperty(b => b.GuestName, AnonymisedName)
                .SetProperty(b => b.GuestEmail, "")
                .SetProperty(b => b.GuestPhone, "")
                .SetProperty(b => b.Occasion, "")
                .SetProperty(b => b.Allergies, Allergens.None)
                .SetProperty(b => b.DietaryNotes, "")
                .SetProperty(b => b.SeatingPreference, "")
                .SetProperty(b => b.Notes, ""), cancellation);

            guest.Name = AnonymisedName;
            guest.Email = null;
            guest.Phone = "";
            guest.Allergies = Allergens.None;
            guest.Preferences = "";
            guest.Notes = "";
            guest.Tags = GuestTags.None;
            guest.MarketingConsentAt = null;
            guest.AnonymisedAt = time.GetUtcNow();
            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);

        return TypedResults.NoContent();
    }
}
