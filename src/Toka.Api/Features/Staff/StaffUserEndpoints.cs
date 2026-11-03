using System.ComponentModel.DataAnnotations;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Email;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Staff;

/// <summary>
/// The Manager's staff list: invite a User by email, change their Role, disable or restore them.
/// An invitation carries a one-time link to set a password; nobody else ever sees it. A disabled
/// account is locked out for good, and its open sessions end at the next security-stamp check.
/// </summary>
public static partial class StaffUserEndpoints
{
    public sealed record UserRow(Guid Id, string Name, string Email, string Role, bool Disabled, bool Invited);

    public sealed record InviteRequest([property: Required, StringLength(100)] string Name, [property: Required, EmailAddress, StringLength(254)] string Email, [property: Required] string Role);

    public sealed record RoleRequest([property: Required] string Role);

    public sealed record SetPasswordRequest([property: Required, EmailAddress] string Email, [property: Required] string Token, [property: Required] string Password);

    public sealed record Created(Guid Id);

    public static IEndpointRouteBuilder MapStaffUserEndpoints(this IEndpointRouteBuilder routes)
    {
        var users = routes.MapGroup("/api/staff/users").WithTags("Staff").RequireAuthorization(StaffPolicies.Manage);
        users.MapGet("/", ListAsync);
        users.MapPost("/", InviteAsync);
        users.MapPut("/{id:guid}/role", ChangeRoleAsync);
        users.MapPost("/{id:guid}/disable", (Guid id, HttpContext http, UserManager<StaffUser> manager) => SetDisabledAsync(id, true, http, manager));
        users.MapPost("/{id:guid}/enable", (Guid id, HttpContext http, UserManager<StaffUser> manager) => SetDisabledAsync(id, false, http, manager));

        routes.MapPost("/api/staff/set-password", SetPasswordAsync).WithTags("Staff").AllowAnonymous().RequireRateLimiting(Platform.Hosting.SignInLimit);
        return routes;
    }

    /// <summary>Locked out until the end of time: how Identity spells "disabled".</summary>
    public static bool IsDisabled(StaffUser user) => user.LockoutEnd == DateTimeOffset.MaxValue;

    private static async Task<IResult> ListAsync(TokaDbContext db, CancellationToken ct)
    {
        var rows = await (
            from user in db.Users
            join userRole in db.UserRoles on user.Id equals userRole.UserId
            join role in db.Roles on userRole.RoleId equals role.Id
            orderby user.DisplayName
            select new { user, Role = role.Name! }).ToListAsync(ct);
        return TypedResults.Ok(rows.Select(r => new UserRow(r.user.Id, r.user.DisplayName, r.user.Email!, r.Role, IsDisabled(r.user), r.user.PasswordHash is null)).ToList());
    }

    private static async Task<IResult> InviteAsync(InviteRequest request, UserManager<StaffUser> users, IEmailSender email, EmailOptions options, ILoggerFactory logs)
    {
        if (!StaffRoles.All.Contains(request.Role))
        {
            return UnknownRole();
        }

        var address = request.Email.Trim();
        if (await users.FindByEmailAsync(address) is not null)
        {
            return Problems.Conflict("staff.email_taken", "There is already a User with that email address.");
        }

        var user = new StaffUser { UserName = address, Email = address, DisplayName = request.Name.Trim(), LockoutEnabled = true };
        var created = await users.CreateAsync(user);
        if (!created.Succeeded)
        {
            return IdentityProblem(created);
        }

        await users.AddToRoleAsync(user, request.Role);
        var token = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(await users.GeneratePasswordResetTokenAsync(user)));
        var link = $"{options.SiteBaseUrl.TrimEnd('/')}/staff/set-password?email={Uri.EscapeDataString(address)}&token={token}";
        try
        {
            await email.SendAsync(new EmailMessage(address, "You are invited to Tōka's staff app",
                $"Dear {user.DisplayName},\n\nYou have a {request.Role} account on Tōka's staff app. Choose a password to start:\n{link}\n\nThe link works once.\n\nTōka"), CancellationToken.None);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The account exists either way; a Manager can see it as invited and send it again.
            LogInviteFailed(logs.CreateLogger(nameof(StaffUserEndpoints)), address, ex);
        }

        return TypedResults.Created($"/api/staff/users/{user.Id}", new Created(user.Id));
    }

    private static async Task<IResult> ChangeRoleAsync(Guid id, RoleRequest request, HttpContext http, UserManager<StaffUser> users)
    {
        if (!StaffRoles.All.Contains(request.Role))
        {
            return UnknownRole();
        }

        if (await FindOtherAsync(id, http, users) is not { } user)
        {
            return OwnOrMissing(id, http, users);
        }

        await users.RemoveFromRolesAsync(user, await users.GetRolesAsync(user));
        await users.AddToRoleAsync(user, request.Role);
        await users.UpdateSecurityStampAsync(user); // the new Role applies at their next session check
        return TypedResults.NoContent();
    }

    private static async Task<IResult> SetDisabledAsync(Guid id, bool disabled, HttpContext http, UserManager<StaffUser> users)
    {
        if (await FindOtherAsync(id, http, users) is not { } user)
        {
            return OwnOrMissing(id, http, users);
        }

        await users.SetLockoutEnabledAsync(user, true);
        await users.SetLockoutEndDateAsync(user, disabled ? DateTimeOffset.MaxValue : null);
        await users.ResetAccessFailedCountAsync(user);
        await users.UpdateSecurityStampAsync(user);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> SetPasswordAsync(SetPasswordRequest request, UserManager<StaffUser> users)
    {
        var user = await users.FindByEmailAsync(request.Email);
        string token;
        try
        {
            token = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(request.Token));
        }
        catch (FormatException)
        {
            return InvalidToken();
        }

        if (user is null || IsDisabled(user))
        {
            return InvalidToken();
        }

        var result = await users.ResetPasswordAsync(user, token, request.Password);
        if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken)))
        {
            return InvalidToken();
        }

        if (!result.Succeeded)
        {
            return IdentityProblem(result);
        }

        user.EmailConfirmed = true;
        await users.UpdateAsync(user);
        return TypedResults.NoContent();
    }

    /// <summary>The target User, unless it is the signed-in Manager: nobody demotes or disables themselves.</summary>
    private static async Task<StaffUser?> FindOtherAsync(Guid id, HttpContext http, UserManager<StaffUser> users) =>
        users.GetUserId(http.User) == id.ToString() ? null : await users.FindByIdAsync(id.ToString());

    private static IResult OwnOrMissing(Guid id, HttpContext http, UserManager<StaffUser> users) =>
        users.GetUserId(http.User) == id.ToString()
            ? Problems.Conflict("staff.own_account", "You cannot change your own role or disable your own account; ask another Manager.")
            : Problems.NotFound("staff.user_not_found", "There is no User with that id.");

    private static IResult UnknownRole() => Problems.Validation("role", $"Use one of {string.Join(", ", StaffRoles.All)}.");

    private static IResult InvalidToken() =>
        Problems.Problem(StatusCodes.Status400BadRequest, "auth.invalid_token", "This link has expired or has already been used. Ask a Manager for a new invitation.");

    private static IResult IdentityProblem(IdentityResult result) =>
        Problems.Validation(new Dictionary<string, string[]> { ["password"] = [.. result.Errors.Select(e => e.Description)] });

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send the staff invitation to {Address}")]
    private static partial void LogInviteFailed(ILogger logger, string address, Exception exception);
}
