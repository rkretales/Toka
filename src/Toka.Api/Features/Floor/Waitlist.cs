using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Settings;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Floor;

public enum WaitlistStatus
{
    Waiting,
    Contacted,
    Booked,
    Removed,
}

/// <summary>A guest's request to be told if a full time becomes free; never turned into a Booking without a host (R23).</summary>
public sealed class WaitlistEntry
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public DateOnly Date { get; init; }

    public required string Service { get; init; }

    public Area Area { get; init; }

    public int PartySize { get; init; }

    public required string Name { get; init; }

    public required string Email { get; init; }

    public string Phone { get; init; } = "";

    public WaitlistStatus Status { get; set; }

    public DateTimeOffset CreatedAt { get; init; }
}

internal sealed class WaitlistEntryConfiguration : IEntityTypeConfiguration<WaitlistEntry>
{
    public void Configure(EntityTypeBuilder<WaitlistEntry> builder)
    {
        builder.ToTable("waitlist_entries");
        builder.Property(e => e.Service).HasMaxLength(16);
        builder.Property(e => e.Area).HasConversion<string>().HasMaxLength(16);
        builder.Property(e => e.Status).HasConversion<string>().HasMaxLength(16);
        builder.Property(e => e.Name).HasMaxLength(120);
        builder.Property(e => e.Email).HasMaxLength(254);
        builder.Property(e => e.Phone).HasMaxLength(40);
        builder.HasIndex(e => e.Date);
    }
}

public static class WaitlistEndpoints
{
    public sealed record JoinRequest(
        DateOnly Date,
        [property: Required, RegularExpression("^(Lunch|Dinner)$")] string Service,
        [property: Required] string Area,
        [property: Range(1, 12)] int PartySize,
        [property: Required, StringLength(120)] string Name,
        [property: Required, EmailAddress, StringLength(254)] string Email,
        [property: StringLength(40)] string? Phone);

    public sealed record EntryResponse(Guid Id, DateOnly Date, string Name, string Email, string Phone, string Service, Area Area, int PartySize, WaitlistStatus Status, bool CanSeatNow);

    public sealed record StatusRequest(WaitlistStatus Status);

    public static IEndpointRouteBuilder MapWaitlistEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapPost("/api/waitlist", JoinAsync).WithTags("Waitlist").AllowAnonymous();
        var staff = routes.MapGroup("/api/staff/waitlist").WithTags("Waitlist").RequireAuthorization(StaffPolicies.FrontOfHouse);
        staff.MapGet("/", ListAsync);
        staff.MapPost("/{id:guid}/status", SetStatusAsync);
        return routes;
    }

    private static async Task<IResult> JoinAsync(JoinRequest request, TokaDbContext db, IFloorNotifier floor, RestaurantClock clock, TimeProvider time, CancellationToken ct)
    {
        if (!AreaCodes.TryParse(request.Area, out var area))
        {
            return Problems.Validation("area", "Use dining-room, counter or tatami-room.");
        }

        var today = await clock.TodayAsync(ct);
        if (request.Date < today || request.Date > today.AddDays(BookingRules.BookingWindow.Days))
        {
            return Problems.Validation("date", "Join the waitlist for a day from today up to 60 days ahead.");
        }

        var entry = new WaitlistEntry
        {
            Date = request.Date,
            Service = request.Service,
            Area = area,
            PartySize = request.PartySize,
            Name = request.Name.Trim(),
            Email = Guests.GuestProfile.Normalise(request.Email),
            Phone = request.Phone?.Trim() ?? "",
            Status = WaitlistStatus.Waiting,
            CreatedAt = time.GetUtcNow(),
        };
        db.Waitlist.Add(entry);
        await db.SaveChangesAsync(ct);
        await floor.BookingsChangedAsync(ct);
        return TypedResults.Created((string?)null, new EntryResponse(entry.Id, entry.Date, entry.Name, entry.Email, entry.Phone, entry.Service, entry.Area, entry.PartySize, entry.Status, false));
    }

    /// <summary>The day's Waitlist, with whether each request could be booked right now (R23: hosts decide).</summary>
    private static async Task<Ok<List<EntryResponse>>> ListAsync(DateOnly date, TokaDbContext db, Availability availability, CancellationToken ct)
    {
        var entries = await db.Waitlist.AsNoTracking()
            .Where(e => e.Date == date && e.Status != WaitlistStatus.Removed)
            .OrderBy(e => e.CreatedAt)
            .ToListAsync(ct);

        // One availability check per distinct (Area, Party Size), however many guests share it.
        var offers = new Dictionary<(Area, int), IReadOnlyList<OfferedTime>>();
        var responses = new List<EntryResponse>();
        foreach (var e in entries)
        {
            if (!offers.TryGetValue((e.Area, e.PartySize), out var times))
            {
                times = await availability.OnAsync(date, e.Area, e.PartySize, byStaff: true, ct);
                offers[(e.Area, e.PartySize)] = times;
            }

            var canSeat = times.Any(o => o.Available && o.Slot.Service == e.Service);
            responses.Add(new EntryResponse(e.Id, e.Date, e.Name, e.Email, e.Phone, e.Service, e.Area, e.PartySize, e.Status, canSeat));
        }

        return TypedResults.Ok(responses);
    }

    private static async Task<IResult> SetStatusAsync(Guid id, StatusRequest request, TokaDbContext db, IFloorNotifier floor, CancellationToken ct)
    {
        var updated = await db.Waitlist.Where(e => e.Id == id).ExecuteUpdateAsync(s => s.SetProperty(e => e.Status, request.Status), ct);
        if (updated == 0)
        {
            return Problems.NotFound("waitlist.not_found", "There is no waitlist entry with that id.");
        }

        await floor.BookingsChangedAsync(ct);
        return TypedResults.NoContent();
    }
}
