using Microsoft.AspNetCore.Identity;

namespace Toka.Api.Features.Staff;

/// <summary>Creates the three Roles and one demo User per Role. Safe to run repeatedly.</summary>
public static class StaffSeeder
{
    public const string ManagerEmail = "aiko.mori@toka.test";
    public const string HostEmail = "lena.fischer@toka.test";
    public const string KitchenEmail = "kenji.sato@toka.test";

    private static readonly (string Email, string Name, string Role)[] DemoUsers =
    [
        (ManagerEmail, "Aiko Mori", StaffRoles.Manager),
        (HostEmail, "Lena Fischer", StaffRoles.Host),
        (KitchenEmail, "Kenji Sato", StaffRoles.Kitchen),
    ];

    public static string DemoEmailFor(string role) => DemoUsers.Single(u => u.Role == role).Email;

    public static bool IsDemoUser(string? email) => DemoUsers.Any(u => string.Equals(u.Email, email, StringComparison.OrdinalIgnoreCase));

    public static async Task SeedAsync(IServiceProvider services, string password)
    {
        var roles = services.GetRequiredService<RoleManager<IdentityRole<Guid>>>();
        var users = services.GetRequiredService<UserManager<StaffUser>>();

        foreach (var role in StaffRoles.All)
        {
            if (!await roles.RoleExistsAsync(role))
            {
                EnsureSucceeded(await roles.CreateAsync(new IdentityRole<Guid>(role)));
            }
        }

        foreach (var (email, name, role) in DemoUsers)
        {
            if (await users.FindByEmailAsync(email) is not null)
            {
                continue;
            }

            var user = new StaffUser { UserName = email, Email = email, EmailConfirmed = true, DisplayName = name };
            EnsureSucceeded(await users.CreateAsync(user, password));
            EnsureSucceeded(await users.AddToRoleAsync(user, role));
        }
    }

    private static void EnsureSucceeded(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new InvalidOperationException(string.Join("; ", result.Errors.Select(e => e.Description)));
        }
    }
}
