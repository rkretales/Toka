using System.ComponentModel.DataAnnotations;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Email;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Staff;

/// <summary>
/// The Manager's staff list: invite a User by email, resend an invitation, change a Role, disable
/// or restore an account. Every change runs in one transaction behind one lock, so two Managers
/// acting at once cannot leave a User with no Role or the restaurant with no active Manager. A
/// disabled account is locked out for good; its sessions end at the next security-stamp check and
/// its live connections are closed at once.
/// </summary>
public static partial class StaffUserEndpoints
{
    public sealed record UserRow(Guid Id, string Name, string Email, string Role, bool Disabled, bool Invited);

    public sealed record InviteRequest([property: Required, StringLength(100)] string Name, [property: Required, EmailAddress, StringLength(254)] string Email, [property: Required] string Role);

    public sealed record RoleRequest([property: Required] string Role);

    public sealed record SetPasswordRequest([property: Required, EmailAddress] string Email, [property: Required] string Token, [property: Required] string Password);

    public sealed record Created(Guid Id);

    public static readonly TimeSpan InvitationValidFor = TimeSpan.FromDays(3);

    /// <summary>One lock for all user management: changes are rare, and serialising them makes the "last Manager" check sound.</summary>
    private const long UserManagementLock = 0x746f6b61_75736572; // "tokauser"

    public static IEndpointRouteBuilder MapStaffUserEndpoints(this IEndpointRouteBuilder routes)
    {
        var users = routes.MapGroup("/api/staff/users").WithTags("Staff").RequireAuthorization(StaffPolicies.Manage);
        users.MapGet("/", ListAsync);
        users.MapPost("/", InviteAsync);
        users.MapPost("/{id:guid}/invitation", ResendAsync);
        users.MapPut("/{id:guid}/role", ChangeRoleAsync);
        users.MapPost("/{id:guid}/disable", (Guid id, HttpContext http, UserManager<StaffUser> manager, TokaDbContext db, HubSessions hubs, IConfiguration configuration, CancellationToken ct) =>
            SetDisabledAsync(id, true, http, manager, db, hubs, configuration, ct));
        users.MapPost("/{id:guid}/enable", (Guid id, HttpContext http, UserManager<StaffUser> manager, TokaDbContext db, HubSessions hubs, IConfiguration configuration, CancellationToken ct) =>
            SetDisabledAsync(id, false, http, manager, db, hubs, configuration, ct));

        routes.MapPost("/api/staff/set-password", SetPasswordAsync).WithTags("Staff").AllowAnonymous().RequireRateLimiting(Hosting.SignInLimit);
        return routes;
    }

    /// <summary>Locked out until the end of time: how Identity spells "disabled".</summary>
    public static bool IsDisabled(StaffUser user) => user.LockoutEnd == DateTimeOffset.MaxValue;

    private static async Task<IResult> ListAsync(TokaDbContext db, CancellationToken ct)
    {
        var rows = await (
            from user in db.Users
            join userRole in db.UserRoles on user.Id equals userRole.UserId into userRoles
            from userRole in userRoles.DefaultIfEmpty()
            join role in db.Roles on userRole.RoleId equals role.Id into roles
            from role in roles.DefaultIfEmpty()
            orderby user.DisplayName
            select new { user, Role = role != null ? role.Name : null }).ToListAsync(ct);
        return TypedResults.Ok(rows.GroupBy(r => r.user.Id).Select(g => g.First()).Select(r =>
            new UserRow(r.user.Id, r.user.DisplayName, r.user.Email!, r.Role ?? "", IsDisabled(r.user), r.user.PasswordHash is null)).ToList());
    }

    private static async Task<IResult> InviteAsync(InviteRequest request, UserManager<StaffUser> users, TokaDbContext db, IEmailSender email, EmailOptions options, IConfiguration configuration, ILoggerFactory logs, CancellationToken ct)
    {
        if (!StaffRoles.All.Contains(request.Role))
        {
            return UnknownRole();
        }

        var address = request.Email.Trim();
        if (IsDemo(configuration) && !IsExampleAddress(address))
        {
            // The public demo must not become a way to send email to strangers.
            return Problems.Validation("email", "In the demo, invitations go only to example addresses: example.com, example.org, example.net or a .test address, or a subdomain of one.");
        }

        StaffUser? user = null;
        IResult? refused = null;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            await LockAsync(db, cancellation);
            if (await users.FindByEmailAsync(address) is not null)
            {
                refused = EmailTaken();
                return false;
            }

            user = new StaffUser { UserName = address, Email = address, DisplayName = request.Name.Trim(), LockoutEnabled = true };
            var created = await users.CreateAsync(user);
            var roled = created.Succeeded ? await users.AddToRoleAsync(user, request.Role) : created;
            refused = roled.Succeeded ? null : IdentityProblem(roled);
            return roled.Succeeded;
        }, ct);

        if (refused is not null)
        {
            return refused;
        }

        await SendInvitationAsync(users, user!, request.Role, email, options, logs);
        return TypedResults.Created($"/api/staff/users/{user!.Id}", new Created(user.Id));
    }

    /// <summary>A fresh link for someone who has not set a password yet: the old one expired, was lost, or died with a change.</summary>
    private static async Task<IResult> ResendAsync(Guid id, UserManager<StaffUser> users, IEmailSender email, EmailOptions options, ILoggerFactory logs)
    {
        var user = await users.FindByIdAsync(id.ToString());
        if (user is null)
        {
            return NotFound();
        }

        if (user.PasswordHash is not null || IsDisabled(user))
        {
            return Problems.Conflict("staff.not_invited", "Only someone who has not set a password yet, and is not disabled, can be sent an invitation.");
        }

        var role = (await users.GetRolesAsync(user)).FirstOrDefault() ?? "";
        await SendInvitationAsync(users, user, role, email, options, logs);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> ChangeRoleAsync(Guid id, RoleRequest request, HttpContext http, UserManager<StaffUser> users, TokaDbContext db, HubSessions hubs, IConfiguration configuration, CancellationToken ct)
    {
        if (!StaffRoles.All.Contains(request.Role))
        {
            return UnknownRole();
        }

        return await ChangeAsync(id, http, users, db, hubs, configuration, async user =>
        {
            if (request.Role != StaffRoles.Manager && !await AnotherActiveManagerAsync(db, user.Id))
            {
                return LastManager();
            }

            var current = await users.GetRolesAsync(user);
            var removed = await users.RemoveFromRolesAsync(user, current);
            var added = removed.Succeeded ? await users.AddToRoleAsync(user, request.Role) : removed;
            return added.Succeeded ? null : IdentityProblem(added);
        }, ct);
    }

    private static Task<IResult> SetDisabledAsync(Guid id, bool disabled, HttpContext http, UserManager<StaffUser> users, TokaDbContext db, HubSessions hubs, IConfiguration configuration, CancellationToken ct) =>
        ChangeAsync(id, http, users, db, hubs, configuration, async user =>
        {
            if (disabled && !await AnotherActiveManagerAsync(db, user.Id))
            {
                return LastManager();
            }

            await users.SetLockoutEnabledAsync(user, true);
            await users.SetLockoutEndDateAsync(user, disabled ? DateTimeOffset.MaxValue : null);
            await users.ResetAccessFailedCountAsync(user);
            return null;
        }, ct);

    /// <summary>
    /// Applies a change to another User inside the user-management lock, then rotates their security
    /// stamp (ending their sessions within a minute) and closes their live connections now.
    /// </summary>
    private static async Task<IResult> ChangeAsync(Guid id, HttpContext http, UserManager<StaffUser> users, TokaDbContext db, HubSessions hubs, IConfiguration configuration, Func<StaffUser, Task<IResult?>> change, CancellationToken ct)
    {
        if (Guid.TryParse(users.GetUserId(http.User), out var me) && me == id)
        {
            return Problems.Conflict("staff.own_account", "You cannot change your own role or disable your own account; ask another Manager.");
        }

        IResult? refused = null;
        var found = false;
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            await LockAsync(db, cancellation);
            var user = await users.FindByIdAsync(id.ToString());
            found = user is not null;
            if (user is null)
            {
                return false;
            }

            if (IsDemo(configuration) && StaffSeeder.IsDemoUser(user.Email))
            {
                refused = Problems.Conflict("staff.demo_user", "The demo accounts stay as they are; invite someone to try this.");
                return false;
            }

            refused = await change(user);
            if (refused is null)
            {
                await users.UpdateSecurityStampAsync(user);
            }

            return refused is null;
        }, ct);

        if (!found)
        {
            return NotFound();
        }

        if (refused is not null)
        {
            return refused;
        }

        hubs.EndFor(id);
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

    /// <summary>
    /// The link carries the token in its fragment, which browsers never send to a server, so it
    /// stays out of request logs and proxies; the page posts it to set-password itself.
    /// </summary>
    private static async Task SendInvitationAsync(UserManager<StaffUser> users, StaffUser user, string role, IEmailSender email, EmailOptions options, ILoggerFactory logs)
    {
        var token = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(await users.GeneratePasswordResetTokenAsync(user)));
        var link = $"{options.SiteBaseUrl.TrimEnd('/')}/staff/set-password#email={Uri.EscapeDataString(user.Email!)}&token={token}";
        try
        {
            await email.SendAsync(new EmailMessage(user.Email!, "You are invited to Tōka's staff app",
                $"Dear {user.DisplayName},\n\nYou have a {role} account on Tōka's staff app. Choose a password to start:\n{link}\n\nThe link works once, for {InvitationValidFor.TotalDays:0} days. If it has expired, ask a Manager to send a new one.\n\nTōka"), CancellationToken.None);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The account exists either way; the Manager sees it as invited and can send the link again.
            LogInviteFailed(logs.CreateLogger(nameof(StaffUserEndpoints)), user.Email!, ex);
        }
    }

    private static Task<int> LockAsync(TokaDbContext db, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({UserManagementLock})", ct);

    private static async Task<bool> AnotherActiveManagerAsync(TokaDbContext db, Guid except)
    {
        var maxValue = DateTimeOffset.MaxValue;
        return await (
            from user in db.Users
            join userRole in db.UserRoles on user.Id equals userRole.UserId
            join role in db.Roles on userRole.RoleId equals role.Id
            where role.Name == StaffRoles.Manager && user.Id != except && user.PasswordHash != null && (user.LockoutEnd == null || user.LockoutEnd != maxValue)
            select user.Id).AnyAsync();
    }

    private static bool IsDemo(IConfiguration configuration) => configuration.GetValue<bool>("Demo:Enabled");

    private static bool IsExampleAddress(string address)
    {
        var domain = address[(address.LastIndexOf('@') + 1)..].ToLowerInvariant();
        string[] examples = ["example.com", "example.org", "example.net"];
        return examples.Any(e => domain == e || domain.EndsWith($".{e}", StringComparison.Ordinal)) || domain.EndsWith(".test", StringComparison.Ordinal) || domain == "test";
    }

    private static IResult UnknownRole() => Problems.Validation("role", $"Use one of {string.Join(", ", StaffRoles.All)}.");

    private static IResult NotFound() => Problems.NotFound("staff.user_not_found", "There is no User with that id.");

    private static IResult EmailTaken() => Problems.Conflict("staff.email_taken", "There is already a User with that email address.");

    private static IResult LastManager() => Problems.Conflict("staff.last_manager", "The restaurant needs at least one active Manager.");

    private static IResult InvalidToken() =>
        Problems.Problem(StatusCodes.Status400BadRequest, "auth.invalid_token", "This link has expired or has already been used. Ask a Manager for a new invitation.");

    /// <summary>Identity's errors, each under the field it is about, so the form that sent it can show it.</summary>
    private static IResult IdentityProblem(IdentityResult result)
    {
        if (result.Errors.Any(e => e.Code is nameof(IdentityErrorDescriber.DuplicateEmail) or nameof(IdentityErrorDescriber.DuplicateUserName)))
        {
            return EmailTaken();
        }

        return Problems.Validation(result.Errors
            .GroupBy(e => e.Code.StartsWith("Password", StringComparison.Ordinal) ? "password" : e.Code.Contains("Email", StringComparison.Ordinal) || e.Code.Contains("UserName", StringComparison.Ordinal) ? "email" : "name")
            .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray()));
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send the staff invitation to {Address}")]
    private static partial void LogInviteFailed(ILogger logger, string address, Exception exception);
}
