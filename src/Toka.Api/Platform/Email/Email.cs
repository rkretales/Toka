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

/// <summary>
/// Sends over SMTP. Locally Aspire points it at Mailpit, whose inbox shows every message; the
/// connection string has the form <c>Endpoint=smtp://host:port</c>.
/// </summary>
public sealed partial class SmtpEmailSender(Uri endpoint, EmailOptions options, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    public async Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        var mime = new MimeMessage();
        mime.From.Add(MailboxAddress.Parse(options.From));
        mime.To.Add(MailboxAddress.Parse(message.To));
        mime.Subject = message.Subject;
        mime.Body = new BodyBuilder { TextBody = message.Body, HtmlBody = message.Html }.ToMessageBody();

        using var client = new SmtpClient();
        await client.ConnectAsync(endpoint.Host, endpoint.Port, SecureSocketOptions.None, ct);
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

        var connection = configuration.GetConnectionString("mailpit");
        var endpoint = connection?.Split(';').Select(p => p.Split('=', 2)).FirstOrDefault(p => p[0] == "Endpoint")?[1];
        if (endpoint is not null)
        {
            services.AddSingleton<IEmailSender>(sp => new SmtpEmailSender(new Uri(endpoint), options, sp.GetRequiredService<ILogger<SmtpEmailSender>>()));
        }
        else
        {
            services.AddSingleton<IEmailSender, LoggingEmailSender>();
        }

        return services;
    }
}
