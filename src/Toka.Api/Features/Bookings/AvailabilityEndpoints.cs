using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Bookings;

public static class AvailabilityEndpoints
{
    public sealed record TimeOffer(string Time, string Service, bool Available, int? SeatsLeft);

    public sealed record OpenDays(DateOnly From, DateOnly To, IReadOnlyList<DateOnly> Open);

    public sealed record ClosureRequest(DateOnly Date, string? Service, [property: StringLength(200)] string? Reason);

    public sealed record ClosureResponse(Guid Id, DateOnly Date, string? Service, string Reason);

    public static IEndpointRouteBuilder MapAvailabilityEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/api/availability", GetAsync).WithTags("Bookings").AllowAnonymous();
        routes.MapGet("/api/availability/days", GetDaysAsync).WithTags("Bookings").AllowAnonymous();

        var closures = routes.MapGroup("/api/staff/closures").WithTags("Bookings").RequireAuthorization(StaffPolicies.Manage);
        closures.MapGet("/", ListClosuresAsync);
        closures.MapPost("/", AddClosureAsync);
        closures.MapDelete("/{id:guid}", RemoveClosureAsync);
        return routes;
    }

    private static async Task<IResult> GetAsync(DateOnly date, string area, int partySize, HttpContext http, Availability availability, CancellationToken ct)
    {
        if (!AreaCodes.TryParse(area, out var parsedArea))
        {
            return Problems.Validation("area", "Use dining-room, counter or tatami-room.");
        }

        var byStaff = http.User.IsInRole(StaffRoles.Manager) || http.User.IsInRole(StaffRoles.Host);
        if (!BookingRules.PartySizeFits(parsedArea, partySize, byStaff))
        {
            return Problems.Validation("partySize", "That party size cannot be booked in this area.");
        }

        var offers = await availability.OnAsync(date, parsedArea, partySize, byStaff, ct);
        return TypedResults.Ok(offers.Select(o => new TimeOffer(o.Slot.Start.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture), o.Slot.Service, o.Available, o.SeatsLeft)).ToList());
    }

    private static async Task<IResult> GetDaysAsync(string area, Availability availability, CancellationToken ct)
    {
        if (!AreaCodes.TryParse(area, out var parsedArea))
        {
            return Problems.Validation("area", "Use dining-room, counter or tatami-room.");
        }

        var (from, to, open) = await availability.OpenDaysAsync(parsedArea, ct);
        return TypedResults.Ok(new OpenDays(from, to, open));
    }

    private static async Task<Ok<List<ClosureResponse>>> ListClosuresAsync(TokaDbContext db, CancellationToken ct) =>
        TypedResults.Ok(await db.Closures.AsNoTracking().OrderBy(c => c.Date).Select(c => new ClosureResponse(c.Id, c.Date, c.Service, c.Reason)).ToListAsync(ct));

    private static async Task<IResult> AddClosureAsync(ClosureRequest request, TokaDbContext db, CancellationToken ct)
    {
        if (request.Service is not (null or ServiceSchedule.Lunch or ServiceSchedule.Dinner))
        {
            return Problems.Validation("service", "Leave the service empty to close the whole day, or use Lunch or Dinner.");
        }

        var closure = new ClosureDay { Date = request.Date, Service = request.Service, Reason = request.Reason?.Trim() ?? "" };
        db.Closures.Add(closure);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return Problems.Conflict("bookings.closure_exists", "That closure already exists.");
        }

        return TypedResults.Created($"/api/staff/closures/{closure.Id}", new ClosureResponse(closure.Id, closure.Date, closure.Service, closure.Reason));
    }

    private static async Task<IResult> RemoveClosureAsync(Guid id, TokaDbContext db, CancellationToken ct) =>
        await db.Closures.Where(c => c.Id == id).ExecuteDeleteAsync(ct) == 0
            ? Problems.NotFound("bookings.closure_not_found", "There is no closure with that id.")
            : TypedResults.NoContent();
}
