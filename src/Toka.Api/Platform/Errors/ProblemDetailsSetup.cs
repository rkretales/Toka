using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Toka.Api.Platform.Errors;

internal static class ProblemDetailsSetup
{
    /// <summary>
    /// Every error the API returns is RFC 9457 <c>application/problem+json</c>: validation and domain
    /// errors from endpoints, unhandled exceptions, and bare status codes such as 404 for unknown routes.
    /// </summary>
    public static IServiceCollection AddTokaProblemDetails(this IServiceCollection services) =>
        services
            // A body that cannot be bound throws in every environment, so the handler below names it the same way.
            .Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true)
            .AddProblemDetails(options => options.CustomizeProblemDetails = context =>
        {
            if (context.Exception is BadHttpRequestException)
            {
                // A body the framework could not bind (an empty date, a string for a number) is the caller's mistake.
                context.ProblemDetails.Title = "The request could not be read.";
                context.ProblemDetails.Extensions["code"] = "request.unreadable";
            }

            context.ProblemDetails.Instance ??= context.HttpContext.Request.Path;
            context.ProblemDetails.Extensions.TryAdd("traceId", context.HttpContext.TraceIdentifier);
            context.ProblemDetails.Extensions.TryAdd("code", DefaultCode(context.ProblemDetails));
            if (context.ProblemDetails is HttpValidationProblemDetails validation)
            {
                CamelCaseKeys(validation.Errors);
            }
        });

    /// <summary>
    /// Built-in validation names fields after C# properties (<c>Name.Ja</c>); clients see JSON names
    /// (<c>name.ja</c>), so error keys are rewritten to match the request body.
    /// </summary>
    private static void CamelCaseKeys(IDictionary<string, string[]> errors)
    {
        foreach (var key in errors.Keys.ToList())
        {
            var camel = string.Join('.', key.Split('.').Select(JsonNamingPolicy.CamelCase.ConvertName));
            if (camel != key)
            {
                errors[camel] = errors[key];
                errors.Remove(key);
            }
        }
    }

    /// <summary>Problems raised by the framework (unknown route, unhandled exception) still get a stable code.</summary>
    private static string DefaultCode(ProblemDetails problem) => problem switch
    {
        HttpValidationProblemDetails => "validation.failed",
        { Status: StatusCodes.Status401Unauthorized } => "auth.required",
        { Status: StatusCodes.Status403Forbidden } => "auth.forbidden",
        { Status: StatusCodes.Status404NotFound } => "http.not_found",
        { Status: StatusCodes.Status405MethodNotAllowed } => "http.method_not_allowed",
        { Status: >= 500 } => "server.error",
        { Status: var status } => $"http.{status}",
    };

    public static WebApplication UseTokaProblemDetails(this WebApplication app)
    {
        app.UseExceptionHandler(new ExceptionHandlerOptions
        {
            StatusCodeSelector = exception => exception is BadHttpRequestException bad ? bad.StatusCode : StatusCodes.Status500InternalServerError,
        });
        app.UseStatusCodePages();
        return app;
    }
}
