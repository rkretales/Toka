using Toka.Api.Platform.Errors;

namespace Toka.Api.Platform.Security;

/// <summary>
/// Staff sign in with a SameSite=Strict cookie. As a second CSRF defence every state-changing API
/// request must carry this custom header: a cross-site form cannot set it, and a cross-site script
/// cannot send it without a CORS preflight, which the API never approves.
/// </summary>
public static class CsrfHeader
{
    public const string Name = "X-Toka-Request";
    public const string Value = "1";

    public static IApplicationBuilder UseCsrfHeaderCheck(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            var request = context.Request;
            var isStateChanging = !(HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method));
            if (isStateChanging && request.Path.StartsWithSegments("/api") && request.Headers[Name] != Value)
            {
                await Problems.CsrfHeaderMissing().ExecuteAsync(context);
                return;
            }

            await next(context);
        });
}
