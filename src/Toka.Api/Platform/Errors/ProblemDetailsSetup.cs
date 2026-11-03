namespace Toka.Api.Platform.Errors;

internal static class ProblemDetailsSetup
{
    /// <summary>
    /// Every error the API returns is RFC 9457 <c>application/problem+json</c>: validation and domain
    /// errors from endpoints, unhandled exceptions, and bare status codes such as 404 for unknown routes.
    /// </summary>
    public static IServiceCollection AddTokaProblemDetails(this IServiceCollection services) =>
        services.AddProblemDetails(options => options.CustomizeProblemDetails = context =>
        {
            context.ProblemDetails.Instance ??= context.HttpContext.Request.Path;
            context.ProblemDetails.Extensions.TryAdd("traceId", context.HttpContext.TraceIdentifier);
            if (context.ProblemDetails is HttpValidationProblemDetails)
            {
                context.ProblemDetails.Extensions.TryAdd("code", "validation.failed");
            }
        });

    public static WebApplication UseTokaProblemDetails(this WebApplication app)
    {
        app.UseExceptionHandler();
        app.UseStatusCodePages();
        return app;
    }
}
