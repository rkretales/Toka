using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Staff;

public static class StaffEndpoints
{
    public sealed record LoginRequest([property: Required, EmailAddress] string Email, [property: Required] string Password);

    public sealed record StaffMember(string Name, string Email, string Role);

    public static IEndpointRouteBuilder MapStaffEndpoints(this IEndpointRouteBuilder routes, IConfiguration configuration)
    {
        var staff = routes.MapGroup("/api/staff").WithTags("Staff");

        staff.MapPost("/login", LoginAsync).AllowAnonymous().RequireRateLimiting(Platform.Hosting.SignInLimit);
        staff.MapPost("/logout", LogoutAsync).RequireAuthorization();
        staff.MapGet("/me", GetMeAsync).RequireAuthorization();
        staff.MapGet("/users", ListUsersAsync).RequireAuthorization(StaffPolicies.Manage);

        if (configuration.GetValue<bool>("Demo:Enabled"))
        {
            staff.MapPost("/demo-login/{role}", DemoLoginAsync).AllowAnonymous();
        }

        return routes;
    }

    private static async Task<IResult> LoginAsync(LoginRequest request, UserManager<StaffUser> users, SignInManager<StaffUser> signIn)
    {
        var user = await users.FindByEmailAsync(request.Email);
        if (user is null)
        {
            // Hash anyway so an unknown address takes as long as a wrong password.
            users.PasswordHasher.HashPassword(new StaffUser { DisplayName = "" }, request.Password);
            return InvalidCredentials();
        }

        var result = await signIn.PasswordSignInAsync(user, request.Password, isPersistent: false, lockoutOnFailure: true);
        if (result.IsLockedOut)
        {
            return Problems.Problem(StatusCodes.Status429TooManyRequests, "auth.locked_out", "Too many failed sign-in attempts. Try again later.");
        }

        return result.Succeeded ? TypedResults.NoContent() : InvalidCredentials();
    }

    private static async Task<IResult> DemoLoginAsync(string role, UserManager<StaffUser> users, SignInManager<StaffUser> signIn)
    {
        var roleName = StaffRoles.All.FirstOrDefault(r => string.Equals(r, role, StringComparison.OrdinalIgnoreCase));
        if (roleName is null)
        {
            return Problems.NotFound("auth.unknown_role", "There is no demo user for that role.");
        }

        var user = await users.FindByEmailAsync(StaffSeeder.DemoEmailFor(roleName));
        if (user is null)
        {
            return Problems.NotFound("auth.demo_user_missing", "The demo user has not been seeded.");
        }

        await signIn.SignInAsync(user, isPersistent: false);
        return TypedResults.NoContent();
    }

    private static async Task<NoContent> LogoutAsync(SignInManager<StaffUser> signIn)
    {
        await signIn.SignOutAsync();
        return TypedResults.NoContent();
    }

    private static async Task<IResult> GetMeAsync(HttpContext http, UserManager<StaffUser> users)
    {
        var user = await users.GetUserAsync(http.User);
        if (user is null)
        {
            return TypedResults.Unauthorized();
        }

        // Every User has exactly one Role; the seeder and user management keep it that way.
        var roles = await users.GetRolesAsync(user);
        return roles is [var role]
            ? TypedResults.Ok(new StaffMember(user.DisplayName, user.Email!, role))
            : Problems.Problem(StatusCodes.Status403Forbidden, "auth.no_role", "Your account has no role. Ask a manager to assign one.");
    }

    private static async Task<Ok<List<StaffMember>>> ListUsersAsync(TokaDbContext db, CancellationToken ct)
    {
        var members = await (
            from user in db.Users
            join userRole in db.UserRoles on user.Id equals userRole.UserId
            join role in db.Roles on userRole.RoleId equals role.Id
            orderby user.DisplayName
            select new StaffMember(user.DisplayName, user.Email!, role.Name!)).ToListAsync(ct);
        return TypedResults.Ok(members);
    }

    private static IResult InvalidCredentials() =>
        Problems.Problem(StatusCodes.Status401Unauthorized, "auth.invalid_credentials", "The email address or password is incorrect.");
}
