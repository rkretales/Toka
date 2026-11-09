using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace Toka.Api.Platform.Email;

public sealed record EmailMessage(string To, string Subject, string Body, string? Html = null);

/// <summary>The email seam: SMTP in every environment, an in-memory recorder in tests (ADR 0009).</summary>
public interface IEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken ct);
}

public sealed class EmailOptions
{
    public string From { get; set; } = "Tōka <reservations@toka.test>";

    /// <summary>Where links in emails point: the guest site.</summary>
    public string SiteBaseUrl { get; set; } = "http://localhost:5174";
}

/// <summary>Where to send: <c>smtp://</c> upgrades to TLS when the server offers it, <c>smtps://</c> is TLS from the start.</summary>
public sealed record SmtpServer(Uri Endpoint, string? Username, string? Password)
{
    /// <summary>Reads <c>Endpoint=smtp://host:port;Username=…;Password=…</c>, the form Aspire gives Mailpit.</summary>
    public static SmtpServer? Parse(string? connection)
    {
        var parts = (connection ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Split('=', 2))
            .Where(p => p.Length == 2)
            .ToDictionary(p => p[0].Trim(), p => p[1].Trim(), StringComparer.OrdinalIgnoreCase);
        return parts.TryGetValue("Endpoint", out var endpoint) && Uri.TryCreate(endpoint, UriKind.Absolute, out var uri)
            ? new SmtpServer(uri, parts.GetValueOrDefault("Username"), parts.GetValueOrDefault("Password"))
            : null;
    }
}

/// <summary>
/// Sends over SMTP: locally to Mailpit, whose inbox shows every message; in production to the
/// provider in the <c>smtp</c> connection string.
/// </summary>
public sealed partial class SmtpEmailSender(SmtpServer server, EmailOptions options, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    public async Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        var mime = new MimeMessage();
        mime.From.Add(MailboxAddress.Parse(options.From));
        mime.To.Add(MailboxAddress.Parse(message.To));
        mime.Subject = message.Subject;
        mime.Body = new BodyBuilder { TextBody = message.Body, HtmlBody = message.Html }.ToMessageBody();

        using var client = new SmtpClient();
        var security = server.Endpoint.Scheme == "smtps" ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTlsWhenAvailable;
        await client.ConnectAsync(server.Endpoint.Host, server.Endpoint.Port, security, ct);
        if (server.Username is { Length: > 0 } user)
        {
            await client.AuthenticateAsync(user, server.Password ?? "", ct);
        }

        await client.SendAsync(mime, ct);
        await client.DisconnectAsync(quit: true, ct);
        LogSent(logger, message.Subject);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Sent email \"{Subject}\"")]
    private static partial void LogSent(ILogger logger, string subject);
}

/// <summary>Used when no SMTP server is configured: the message is logged, not lost silently.</summary>
public sealed partial class LoggingEmailSender(ILogger<LoggingEmailSender> logger) : IEmailSender
{
    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        LogNotSent(logger, message.Subject);
        return Task.CompletedTask;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "No SMTP server configured; email \"{Subject}\" was not sent")]
    private static partial void LogNotSent(ILogger logger, string subject);
}

public static class EmailSetup
{
    public static IServiceCollection AddTokaEmail(this IServiceCollection services, IConfiguration configuration)
    {
        var options = configuration.GetSection("Email").Get<EmailOptions>() ?? new EmailOptions();
        services.AddSingleton(options);

        var server = SmtpServer.Parse(configuration.GetConnectionString("smtp") ?? configuration.GetConnectionString("mailpit"));
        IEmailSender Delivery(IServiceProvider sp) => server is not null
            ? new SmtpEmailSender(server, options, sp.GetRequiredService<ILogger<SmtpEmailSender>>())
            : new LoggingEmailSender(sp.GetRequiredService<ILogger<LoggingEmailSender>>());

        // Requests queue their email and return; the dispatcher sends it (see OutgoingEmails).
        services.AddSingleton<OutgoingEmails>();
        services.AddSingleton<IEmailSender, QueuedEmailSender>();
        services.AddHostedService(sp => new EmailDispatcher(sp.GetRequiredService<OutgoingEmails>(), Delivery(sp), sp.GetRequiredService<ILogger<EmailDispatcher>>()));

        return services;
    }
}
