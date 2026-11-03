using System.Collections.Concurrent;
using Toka.Api.Platform.Email;

namespace Toka.IntegrationTests.Infrastructure;

/// <summary>Stands in for SMTP at the email seam; tests read what would have been sent.</summary>
public sealed class InMemoryEmailSender : IEmailSender
{
    private readonly ConcurrentQueue<EmailMessage> _sent = new();

    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        _sent.Enqueue(message);
        return Task.CompletedTask;
    }

    public IReadOnlyList<EmailMessage> SentTo(string address) => [.. _sent.Where(m => m.To == address)];
}
