using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Settings;
using Toka.Api.Platform;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Catering;

/// <summary>
/// Reminds each client once, three days before the Balance is due (R40). The reminder is recorded
/// in the same transaction that picks the event, and the email goes after the commit, so two app
/// instances never remind twice and a failed email is logged, not retried into spam.
/// </summary>
public sealed class BalanceReminders(TokaDbContext db, RestaurantClock clock, CateringEmails emails) : ISweep
{
    public async Task<int> SweepAsync(DateTimeOffset now, CancellationToken ct)
    {
        var today = await clock.TodayAsync(ct);
        var lastEventDate = today.AddDays(CateringRules.ReminderDaysBeforeDue + CateringRules.BalanceDueDaysBefore);
        var due = new List<(CateringEvent Event, decimal Balance)>();
        await db.InTransactionAsync(async (_, cancellation) =>
        {
            db.ChangeTracker.Clear();
            due.Clear();
            var events = await db.CateringEvents
                .FromSql($"SELECT * FROM catering_events WHERE status = 'Confirmed' AND balance_reminder_sent_at IS NULL FOR UPDATE SKIP LOCKED")
                .Where(e => e.EventDate <= lastEventDate)
                .ToListAsync(cancellation);
            foreach (var e in events)
            {
                var latest = await db.QuoteVersions.AsNoTracking().IgnoreAutoIncludes().Where(v => v.EventId == e.Id).MaxAsync(v => v.Gross, cancellation);
                e.BalanceReminderSentAt = now;
                if (latest - e.Paid > 0)
                {
                    due.Add((e, latest - e.Paid));
                }
            }

            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);

        foreach (var (e, balance) in due)
        {
            await emails.SendBalanceReminderAsync(e, balance, ct);
        }

        return due.Count;
    }
}
