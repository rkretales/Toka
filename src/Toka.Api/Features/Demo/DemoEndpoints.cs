using Toka.Api.Platform;

namespace Toka.Api.Features.Demo;

/// <summary>
/// The hand-testing guide for a demo with Demo:Scenarios on: what to try, with its links, and a
/// reset that puts every scenario back as it started.
/// </summary>
public static class DemoEndpoints
{
    public static bool ScenariosOn(IConfiguration configuration) =>
        configuration.GetValue<bool>("Demo:Enabled") && configuration.GetValue<bool>("Demo:Scenarios");

    public static IServiceCollection AddDemoScenarios(this IServiceCollection services, IConfiguration configuration)
    {
        if (ScenariosOn(configuration))
        {
            services.AddScoped<DemoScenarios>();
            services.AddScoped<ISweep, DemoScenarioSweep>();
        }

        return services;
    }

    public static IEndpointRouteBuilder MapDemoEndpoints(this IEndpointRouteBuilder routes)
    {
        if (!ScenariosOn(routes.ServiceProvider.GetRequiredService<IConfiguration>()))
        {
            return routes;
        }

        var demo = routes.MapGroup("/api/staff/demo/scenarios").WithTags("Demo").RequireAuthorization();
        demo.MapGet("/", async (DemoScenarios scenarios, CancellationToken ct) => TypedResults.Ok(await scenarios.GuideAsync(ct)));
        demo.MapPost("/reset", async (DemoScenarios scenarios, CancellationToken ct) => TypedResults.Ok(await scenarios.ResetAsync(ct)));
        return routes;
    }
}

/// <summary>Puts the scenarios in place on the first sweep and again after midnight, so today always has a service.</summary>
public sealed class DemoScenarioSweep(DemoScenarios scenarios) : ISweep
{
    public async Task<int> SweepAsync(DateTimeOffset now, CancellationToken ct) =>
        await scenarios.AreCurrentAsync(ct) ? 0 : (await scenarios.ResetAsync(ct, force: false)).Count;
}
