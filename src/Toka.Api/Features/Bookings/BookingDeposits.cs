using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Payments;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Bookings;

/// <summary>A paid Deposit confirms its Booking, unless the hold has already lapsed (R18).</summary>
public sealed class BookingDepositHandler(TokaDbContext db, BookingEmails emails, TimeProvider time) : IPaymentHandler
{
    public PaymentPurpose Purpose => PaymentPurpose.BookingDeposit;

    public async Task<PaymentAcceptance> OnApprovedAsync(Payment payment, CancellationToken ct)
    {
        var booking = await db.Bookings.SingleAsync(b => b.Id == payment.SubjectId, ct);
        if (booking.Status is BookingStatus.Confirmed)
        {
            // A top-up after a larger party (R20).
            booking.DepositPaid += payment.Amount;
            await db.SaveChangesAsync(ct);
            return PaymentAcceptance.Accepted;
        }

        if (booking.Status != BookingStatus.PendingPayment)
        {
            return PaymentAcceptance.TooLate;
        }

        if (time.GetUtcNow() > booking.PaymentDueBy)
        {
            await BookingLapses.LapseAsync(db, [booking.Id], CancellationToken.None);
            return PaymentAcceptance.TooLate;
        }

        booking.Status = BookingStatus.Confirmed;
        booking.DepositPaid += payment.Amount;
        booking.PaymentDueBy = null;
        await db.SaveChangesAsync(ct);
        await emails.SendConfirmationAsync(booking, ct);
        return PaymentAcceptance.Accepted;
    }
}

/// <summary>Releases Bookings whose Deposit was not paid in time (R18).</summary>
public static class BookingLapses
{
    public static async Task<int> LapseOverdueAsync(TokaDbContext db, DateTimeOffset now, CancellationToken ct)
    {
        var overdue = await db.Bookings
            .Where(b => b.Status == BookingStatus.PendingPayment && b.PaymentDueBy < now)
            .Select(b => b.Id)
            .ToListAsync(ct);
        if (overdue.Count > 0)
        {
            await LapseAsync(db, overdue, ct);
        }

        return overdue.Count;
    }

    public static async Task LapseAsync(TokaDbContext db, IReadOnlyCollection<Guid> bookingIds, CancellationToken ct)
    {
        await db.Bookings.Where(b => bookingIds.Contains(b.Id) && b.Status == BookingStatus.PendingPayment)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Lapsed).SetProperty(b => b.PaymentDueBy, (DateTimeOffset?)null), ct);
        await db.BookingAssignments.Where(a => bookingIds.Contains(a.BookingId)).ExecuteDeleteAsync(ct);
        await db.Payments.Where(p => p.Purpose == PaymentPurpose.BookingDeposit && bookingIds.Contains(p.SubjectId) && p.Status == PaymentStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, PaymentStatus.Expired), ct);
    }
}

/// <summary>Checks every minute for unpaid Bookings past their hold.</summary>
public sealed partial class BookingLapseSweeper(IServiceScopeFactory scopes, TimeProvider time, ILogger<BookingLapseSweeper> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var lapsed = await BookingLapses.LapseOverdueAsync(scope.ServiceProvider.GetRequiredService<TokaDbContext>(), time.GetUtcNow(), stoppingToken);
                if (lapsed > 0)
                {
                    LogLapsed(logger, lapsed);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogSweepFailed(logger, ex);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "{Count} unpaid bookings lapsed")]
    private static partial void LogLapsed(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Lapsing unpaid bookings failed; will retry")]
    private static partial void LogSweepFailed(ILogger logger, Exception exception);
}
