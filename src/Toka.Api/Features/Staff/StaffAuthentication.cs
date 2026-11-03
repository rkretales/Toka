using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;

namespace Toka.Api.Features.Staff;

public static class StaffAuthentication
{
    public static IServiceCollection AddStaffAuthentication(this IServiceCollection services, IHostEnvironment environment)
    {
        services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies();
        services.AddStaffIdentity().AddSignInManager();

        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = "toka.staff";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            // Local Aspire and tests run over http; anywhere else the cookie is HTTPS-only, even behind a TLS-terminating proxy.
            options.Cookie.SecurePolicy = environment.IsProduction() ? CookieSecurePolicy.Always : CookieSecurePolicy.SameAsRequest;
            options.ExpireTimeSpan = TimeSpan.FromHours(12);
            options.SlidingExpiration = true;

            // An API answers with status codes, not redirects to a login page.
            options.Events = new CookieAuthenticationEvents
            {
                OnRedirectToLogin = context => Problems
                    .Problem(StatusCodes.Status401Unauthorized, "auth.required", "Sign in to continue.")
                    .ExecuteAsync(context.HttpContext),
                OnRedirectToAccessDenied = context => Problems
                    .Problem(StatusCodes.Status403Forbidden, "auth.forbidden", "Your role does not allow this.")
                    .ExecuteAsync(context.HttpContext),
            };
        });

        services.AddStaffPolicies();
        return services;
    }

    /// <summary>User and Role stores without sign-in; also used by the migration worker to seed Users.</summary>
    public static IdentityBuilder AddStaffIdentity(this IServiceCollection services) =>
        services.AddIdentityCore<StaffUser>(options =>
            {
                options.User.RequireUniqueEmail = true;
                options.Password.RequiredLength = 12;
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<TokaDbContext>();
}
