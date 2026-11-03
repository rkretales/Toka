using Microsoft.AspNetCore.Identity;

namespace Toka.Api.Features.Staff;

/// <summary>A User: a staff member who signs in to the staff app.</summary>
public sealed class StaffUser : IdentityUser<Guid>
{
    public required string DisplayName { get; set; }
}
