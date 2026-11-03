namespace Toka.Api.Platform;

/// <summary>
/// One origin for guests, staff and the API (ADR 0010): in production the API serves the built
/// web app, and every client-side route that is not under /api or /hubs falls back to index.html.
/// </summary>
public static class Hosting
{
    public static WebApplication UseSecurityHeaders(this WebApplication app)
    {
        app.Use((context, next) =>
        {
            var headers = context.Response.Headers;
            headers.XContentTypeOptions = "nosniff";
            headers.XFrameOptions = "DENY";
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            return next(context);
        });
        return app;
    }

    public static WebApplication MapWebApp(this WebApplication app)
    {
        app.UseDefaultFiles();
        app.UseStaticFiles();
        // Unknown /api and /hubs paths stay 404 problems, for any method; anything else is a page the web app routes.
        app.MapFallback("api/{**path}", () => Results.NotFound());
        app.MapFallback("hubs/{**path}", () => Results.NotFound());
        app.MapFallbackToFile("index.html");
        return app;
    }
}
