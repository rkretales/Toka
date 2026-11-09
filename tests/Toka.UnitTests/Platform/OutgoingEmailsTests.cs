using Microsoft.Extensions.Logging.Abstractions;
using Toka.Api.Platform.Email;

namespace Toka.UnitTests.Platform;

public sealed class OutgoingEmailsTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Queuing_returns_at_once_and_the_dispatcher_sends_in_the_background()
    {
        var slow = new SlowSender();
        var queue = new OutgoingEmails();
        using var dispatcher = new EmailDispatcher(queue, slow, NullLogger<EmailDispatcher>.Instance);
        await dispatcher.StartAsync(Ct);

        var queued = new QueuedEmailSender(queue).SendAsync(new EmailMessage("guest@example.com", "Your booking", "…"), Ct);

        queued.IsCompletedSuccessfully.ShouldBeTrue();
        (await slow.Sent.Task.WaitAsync(TimeSpan.FromSeconds(5), Ct)).Subject.ShouldBe("Your booking");
        await dispatcher.StopAsync(Ct);
    }

    [Fact]
    public async Task A_failed_send_does_not_stop_the_ones_after_it()
    {
        var flaky = new FailsFirstSender();
        var queue = new OutgoingEmails();
        using var dispatcher = new EmailDispatcher(queue, flaky, NullLogger<EmailDispatcher>.Instance);
        await dispatcher.StartAsync(Ct);
        var sender = new QueuedEmailSender(queue);

        await sender.SendAsync(new EmailMessage("a@example.com", "First", "…"), Ct);
        await sender.SendAsync(new EmailMessage("b@example.com", "Second", "…"), Ct);

        (await flaky.Sent.Task.WaitAsync(TimeSpan.FromSeconds(5), Ct)).Subject.ShouldBe("Second");
        await dispatcher.StopAsync(Ct);
    }

    private sealed class SlowSender : IEmailSender
    {
        public TaskCompletionSource<EmailMessage> Sent { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task SendAsync(EmailMessage message, CancellationToken ct)
        {
            await Task.Delay(200, ct);
            Sent.TrySetResult(message);
        }
    }

    private sealed class FailsFirstSender : IEmailSender
    {
        private int _calls;

        public TaskCompletionSource<EmailMessage> Sent { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task SendAsync(EmailMessage message, CancellationToken ct)
        {
            if (Interlocked.Increment(ref _calls) == 1)
            {
                throw new InvalidOperationException("SMTP is down");
            }

            Sent.TrySetResult(message);
            return Task.CompletedTask;
        }
    }
}
