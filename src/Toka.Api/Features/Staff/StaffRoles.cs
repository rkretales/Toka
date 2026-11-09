namespace Toka.Api.Features.Staff;

public static class StaffRoles
{
    public const string Manager = nameof(Manager);
    public const string Host = nameof(Host);
    public const string Kitchen = nameof(Kitchen);

    public static readonly IReadOnlyList<string> All = [Manager, Host, Kitchen];
}

/// <summary>Authorization policies. Endpoints name what they need, not which Roles have it.</summary>
public static class StaffPolicies
{
    /// <summary>Settings, Users, menu, costing, money figures, dashboards.</summary>
    public const string Manage = "staff.manage";

    /// <summary>Bookings, floor plan, Waitlist, Guest Profiles without spend.</summary>
    public const string FrontOfHouse = "staff.front-of-house";

    /// <summary>Kitchen Screen and Sold Out.</summary>
    public const string Kitchen = "staff.kitchen";

    /// <summary>The day's service in figures and its allergies, without guest names: every Role.</summary>
    public const string Service = "staff.service";

    public static IServiceCollection AddStaffPolicies(this IServiceCollection services)
    {
        services.AddAuthorizationBuilder()
            .AddPolicy(Manage, p => p.RequireRole(StaffRoles.Manager))
            .AddPolicy(FrontOfHouse, p => p.RequireRole(StaffRoles.Manager, StaffRoles.Host))
            .AddPolicy(Kitchen, p => p.RequireRole(StaffRoles.Manager, StaffRoles.Kitchen))
            .AddPolicy(Service, p => p.RequireRole(StaffRoles.Manager, StaffRoles.Host, StaffRoles.Kitchen));
        return services;
    }
}
