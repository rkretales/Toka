using System.IO.Compression;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.ResponseCompression;

namespace Toka.Api.Platform;

/// <summary>
/// One origin for guests, staff and the API (ADR 0010): in production the API serves the built
/// web app, and every client-side route that is not under /api or /hubs falls back to index.html.
/// </summary>
public static class Hosting
{
    public const string SignInLimit = "sign-in";

    public static IServiceCollection AddTokaHosting(this IServiceCollection services, IConfiguration configuration)
    {
        // Behind a TLS-terminating proxy, the scheme and client address come from its headers.
        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.KnownIPNetworks.Clear();
            options.KnownProxies.Clear();
        });

        // Password guessing: a few attempts a minute per address, on top of Identity's lockout.
        var permits = configuration.GetValue("SignIn:AttemptsPerMinute", 10);
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(SignInLimit, context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1) }));
        });

        // The web app's scripts and styles, and API JSON, shrink three to five times. Responses
        // carry no secret beside reflected input (the session is a cookie, CSRF a fixed header),
        // so compressing over HTTPS does not open a BREACH-style leak.
        services.AddResponseCompression(options =>
        {
            options.EnableForHttps = true;
            options.Providers.Add<BrotliCompressionProvider>();
            options.Providers.Add<GzipCompressionProvider>();
            options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Append("application/problem+json");
        });
        services.Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Fastest);
        services.Configure<GzipCompressionProviderOptions>(options => options.Level = CompressionLevel.Fastest);
        return services;
    }

    public static WebApplication UseTokaHosting(this WebApplication app)
    {
        app.UseForwardedHeaders();
        app.UseResponseCompression();
        if (app.Environment.IsProduction())
        {
            app.UseHsts();
        }

        app.UseRateLimiter();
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
        // Built assets have a content hash in their name, so a browser may keep them for good;
        // index.html names the current ones, so it is checked on every visit.
        var files = new StaticFileOptions
        {
            OnPrepareResponse = context => context.Context.Response.Headers.CacheControl =
                context.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache",
        };
        app.UseDefaultFiles();
        app.UseStaticFiles(files);
        // Unknown /api and /hubs paths stay 404 problems, for any method; anything else is a page the web app routes.
        app.MapFallback("api/{**path}", () => Results.NotFound());
        app.MapFallback("hubs/{**path}", () => Results.NotFound());
        app.MapFallbackToFile("index.html", files);
        return app;
    }
}
