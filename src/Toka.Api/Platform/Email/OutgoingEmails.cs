using System.Threading.Channels;

namespace Toka.Api.Platform.Email;

/// <summary>
/// Emails waiting to be sent. A guest's booking, order or enquiry must not wait for an SMTP server
/// to answer, so requests drop their message here and return; <see cref="EmailDispatcher"/> sends
/// it a moment later. The queue lives in memory: a message queued as the process stops is lost,
/// which an outbox table would prevent at the cost of a migration and a sweep. For a demo whose
/// mail goes to Mailpit that trade is the right one; a production deployment would take the outbox.
/// </summary>
public sealed class OutgoingEmails
{
    private readonly Channel<EmailMessage> _messages = Channel.CreateUnbounded<EmailMessage>(new UnboundedChannelOptions { SingleReader = true });

    public ChannelWriter<EmailMessage> Writer => _messages.Writer;

    public ChannelReader<EmailMessage> Reader => _messages.Reader;
}

/// <summary>The <see cref="IEmailSender"/> requests see: it queues and returns at once.</summary>
public sealed class QueuedEmailSender(OutgoingEmails queue) : IEmailSender
{
    public Task SendAsync(EmailMessage message, CancellationToken ct)
    {
        // Unbounded, so the write cannot wait; it fails only once the queue is closed at shutdown.
        queue.Writer.TryWrite(message);
        return Task.CompletedTask;
    }
}

/// <summary>Sends queued emails one at a time through the real sender; a failure is logged and the next one goes.</summary>
public sealed partial class EmailDispatcher(OutgoingEmails queue, IEmailSender delivery, ILogger<EmailDispatcher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var message in queue.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await delivery.SendAsync(message, stoppingToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                LogFailed(logger, exception, message.Subject);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Could not send email \"{Subject}\"")]
    private static partial void LogFailed(ILogger logger, Exception exception, string subject);
}
