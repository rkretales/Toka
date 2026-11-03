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
public sealed class BalanceReminders(TokaDbContext db, RestaurantClock clock, CateringQuotes quotes, CateringEmails emails) : ISweep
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
                .FromSql($"SELECT * FROM catering_events WHERE status = 'Confirmed' AND balance_reminder_sent_at IS NULL AND event_date <= {lastEventDate} FOR UPDATE SKIP LOCKED")
                .ToListAsync(cancellation);
            foreach (var e in events)
            {
                // Marked either way, so it is looked at once; a Balance already overdue is for staff to chase, not "due soon".
                e.BalanceReminderSentAt = now;
                var balance = (await quotes.LatestAsync(e.Id, cancellation))!.Gross - e.Paid;
                if (balance > 0 && today <= CateringRules.BalanceDueOn(e.EventDate))
                {
                    due.Add((e, balance));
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
