using Toka.Api.Features.Staff;

namespace Toka.Api.Features.Costing;

/// <summary>Costing is Manager-only: ingredient prices and margins are commercially sensitive.</summary>
public static class CostingEndpoints
{
    public static IEndpointRouteBuilder MapCostingEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGroup("/api/staff/costing")
            .WithTags("Costing")
            .RequireAuthorization(StaffPolicies.Manage)
            .MapIngredientEndpoints()
            .MapRecipeEndpoints()
            .MapMarginEndpoints();
        return routes;
    }
}
