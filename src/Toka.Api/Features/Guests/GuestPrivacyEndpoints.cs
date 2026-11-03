using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Guests;

/// <summary>Merging duplicates (R30), exporting and anonymising a Guest (R31, ADR 0007). Managers only.</summary>
public static class GuestPrivacyEndpoints
{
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
            // Lock both rows in a fixed order: concurrent bookings (which lock the profile they attach
            // to) wait, and two opposite merges cannot deadlock.
            Guid[] ids = [id, request.IntoGuestId];
            var locked = await db.Guests.FromSql($"SELECT * FROM guests WHERE id = ANY({ids}) AND anonymised_at IS NULL ORDER BY id FOR UPDATE").ToListAsync(cancellation);
            var source = locked.SingleOrDefault(g => g.Id == id);
            var target = locked.SingleOrDefault(g => g.Id == request.IntoGuestId);
            if (source is null || target is null)
            {
                return false;
            }

            target.Absorb(source);

            await db.Bookings.Where(b => b.GuestId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(b => b.GuestId, target.Id), cancellation);
            await db.Orders.Where(o => o.GuestId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(o => o.GuestId, target.Id), cancellation);
            await db.CateringEvents.Where(e => e.GuestId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(e => e.GuestId, target.Id), cancellation);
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
        var orders = await db.Orders.AsNoTracking().Where(o => o.GuestId == id).OrderBy(o => o.SlotStartsAt).ToListAsync(ct);
        var catering = await db.CateringEvents.AsNoTracking().Where(e => e.GuestId == id).OrderBy(e => e.EventDate).ToListAsync(ct);
        var cateringIds = catering.Select(e => e.Id).ToList();
        var quotes = (await db.QuoteVersions.AsNoTracking().Where(v => cateringIds.Contains(v.EventId)).OrderBy(v => v.Number).ToListAsync(ct)).ToLookup(v => v.EventId);
        var waitlist = guest.Email is null ? [] : await db.Waitlist.AsNoTracking().Where(w => w.Email == guest.Email).ToListAsync(ct);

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
                b.GuestName,
                b.GuestEmail,
                b.GuestPhone,
                b.MarketingConsent,
                b.Occasion,
                allergies = b.Allergies.ToCodes(),
                b.DietaryNotes,
                b.SeatingPreference,
                b.Notes,
                b.DepositPaid,
            }),
            bills = bills.Select(b => new { b.ClosedAt, b.Covers, b.Gross, lines = b.Lines.Select(l => new { l.Name, l.Quantity, l.Gross }) }),
            orders = orders.Select(o => new
            {
                o.Reference,
                o.Method,
                o.Status,
                o.SlotStartsAt,
                o.GuestName,
                o.GuestEmail,
                o.GuestPhone,
                o.Street,
                o.Postcode,
                o.Notes,
                o.Gross,
                lines = o.Lines.Select(l => new { l.Name, l.Quantity, l.Gross }),
            }),
            cateringEvents = catering.Select(e => new
            {
                e.Reference,
                e.Status,
                e.EventDate,
                e.StartTime,
                e.Guests,
                e.Address,
                e.GuestName,
                e.GuestEmail,
                e.GuestPhone,
                e.Message,
                e.DepositPaid,
                e.BalancePaid,
                e.Refunded,
                quoteVersions = quotes[e.Id].Select(v => new { v.Number, v.Guests, v.SentAt, v.Gross, v.Note, lines = v.Lines.Select(l => new { l.Name, l.Quantity, l.Gross }) }),
            }),
            waitlist = waitlist.Select(w => new { w.Date, w.Service, w.Area, w.PartySize, w.Name, w.Email, w.Phone, w.Status }),
        });
    }

    /// <summary>ADR 0007: personal data goes; amounts, dates and Dishes stay, so reports do not change.</summary>
    private static async Task<IResult> AnonymiseAsync(Guid id, TokaDbContext db, TimeProvider time, CancellationToken ct)
    {
        var found = await db.Guests.AsNoTracking().SingleOrDefaultAsync(g => g.Id == id, ct);
        if (found is null)
        {
            return GuestEndpoints.NotFound();
        }

        if (found.AnonymisedAt is not null)
        {
            return Problems.Conflict("guest.already_anonymised", "This guest has already been anonymised.");
        }

        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            // Lock the profile first: a booking attaching to it waits, then finds the email gone.
            var guest = await db.Guests.FromSql($"SELECT * FROM guests WHERE id = {id} FOR UPDATE").SingleAsync(cancellation);
            var email = guest.Email;

            // Manage Links stop working: the token hash is replaced and the encrypted copy dropped.
            var bookings = await db.Bookings.Where(b => b.GuestId == id).ToListAsync(cancellation);
            foreach (var booking in bookings)
            {
                booking.ManageTokenHash = Common.ManageTokens.Issue().Hash;
                booking.ProtectedManageToken = "";
                booking.MarketingConsent = false;
            }

            await db.SaveChangesAsync(cancellation);
            await db.Bookings.Where(b => b.GuestId == id).ExecuteUpdateAsync(s => s
                .SetProperty(b => b.GuestName, GuestProfile.AnonymisedName)
                .SetProperty(b => b.GuestEmail, "")
                .SetProperty(b => b.GuestPhone, "")
                .SetProperty(b => b.Occasion, "")
                .SetProperty(b => b.Allergies, Allergens.None)
                .SetProperty(b => b.DietaryNotes, "")
                .SetProperty(b => b.SeatingPreference, "")
                .SetProperty(b => b.Notes, ""), cancellation);

            // Tracking links die the same way; the Order's amounts and lines stay for the reports.
            var orders = await db.Orders.Where(o => o.GuestId == id).ToListAsync(cancellation);
            foreach (var order in orders)
            {
                order.TrackingTokenHash = Common.ManageTokens.Issue().Hash;
                order.ProtectedTrackingToken = "";
            }

            await db.SaveChangesAsync(cancellation);
            await db.Orders.Where(o => o.GuestId == id).ExecuteUpdateAsync(s => s
                .SetProperty(o => o.GuestName, GuestProfile.AnonymisedName)
                .SetProperty(o => o.GuestEmail, "")
                .SetProperty(o => o.GuestPhone, "")
                .SetProperty(o => o.Street, "")
                .SetProperty(o => o.Postcode, "")
                .SetProperty(o => o.Notes, ""), cancellation);

            // Quote links die too; amounts and Quote lines stay as the financial record.
            await db.CateringEvents.Where(e => e.GuestId == id).ExecuteUpdateAsync(s => s
                .SetProperty(e => e.ManageTokenHash, "")
                .SetProperty(e => e.ProtectedManageToken, "")
                .SetProperty(e => e.GuestName, GuestProfile.AnonymisedName)
                .SetProperty(e => e.GuestEmail, "")
                .SetProperty(e => e.GuestPhone, "")
                .SetProperty(e => e.Address, "")
                .SetProperty(e => e.Message, ""), cancellation);
            await db.QuoteVersions.Where(v => db.CateringEvents.Any(e => e.Id == v.EventId && e.GuestId == id))
                .ExecuteUpdateAsync(s => s.SetProperty(v => v.Note, ""), cancellation);

            if (email is not null)
            {
                await db.Waitlist.Where(w => w.Email == email).ExecuteDeleteAsync(cancellation);
            }

            guest.Anonymise(time.GetUtcNow());
            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);

        return TypedResults.NoContent();
    }
}
