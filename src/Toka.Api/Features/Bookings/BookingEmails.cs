using System.Globalization;
using Microsoft.AspNetCore.DataProtection;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Email;

namespace Toka.Api.Features.Bookings;

/// <summary>Confirmation and cancellation emails, in the language the guest booked in.</summary>
public sealed class BookingEmails(IEmailSender sender, EmailOptions options, RestaurantClock clock, RestaurantSettingsReader settings, IDataProtectionProvider protection)
{
    private readonly IDataProtector _tokens = protection.CreateProtector("Toka.ManageLinks");

    /// <summary>Encrypts a Manage Link token so a later email (after payment) can include it again.</summary>
    public string Protect(string token) => _tokens.Protect(token);

    public async Task SendConfirmationAsync(Booking booking, CancellationToken ct)
    {
        var link = $"{options.SiteBaseUrl.TrimEnd('/')}/booking/{_tokens.Unprotect(booking.ProtectedManageToken)}";
        var when = await LocalTimeAsync(booking, ct);
        var deposit = booking.DepositPaid > 0 ? await MoneyAsync(booking.DepositPaid, ct) : null;

        var (subject, body) = booking.Language == "ja"
            ? ($"ご予約を承りました（{booking.Reference}）",
               $"{booking.GuestName} 様\n\n{when}、{booking.PartySize}名様のご予約を承りました。\n" +
               (deposit is null ? "" : $"ご予約金 {deposit} をお預かりしております。ご来店の48時間前までのキャンセルは全額返金いたします。\n") +
               $"\nご予約の確認・変更・キャンセル：\n{link}\n\n灯花")
            : ($"Your booking is confirmed ({booking.Reference})",
               $"Dear {booking.GuestName},\n\nWe look forward to seeing you on {when}, party of {booking.PartySize}.\n" +
               (deposit is null ? "" : $"We have received your deposit of {deposit}. It is refunded in full if you cancel more than 48 hours before.\n") +
               $"\nView, change or cancel your booking:\n{link}\n\nTōka");

        await sender.SendAsync(new EmailMessage(booking.GuestEmail, subject, body), ct);
    }

    public async Task SendCancellationAsync(Booking booking, decimal refunded, CancellationToken ct)
    {
        var when = await LocalTimeAsync(booking, ct);
        var refund = await MoneyAsync(refunded, ct);
        var (subject, body) = booking.Language == "ja"
            ? ($"ご予約をキャンセルしました（{booking.Reference}）",
               $"{booking.GuestName} 様\n\n{when}のご予約をキャンセルいたしました。" + (refunded > 0 ? $"\n{refund} を返金いたします。" : "") + "\n\n灯花")
            : ($"Your booking is cancelled ({booking.Reference})",
               $"Dear {booking.GuestName},\n\nYour booking for {when} is cancelled." + (refunded > 0 ? $" We are refunding {refund}." : "") + "\n\nTōka");

        await sender.SendAsync(new EmailMessage(booking.GuestEmail, subject, body), ct);
    }

    private async Task<string> LocalTimeAsync(Booking booking, CancellationToken ct)
    {
        var local = TimeZoneInfo.ConvertTime(booking.StartsAt, await clock.TimeZoneAsync(ct));
        return booking.Language == "ja"
            ? local.ToString("yyyy年M月d日（ddd） HH:mm", CultureInfo.GetCultureInfo("ja-JP"))
            : local.ToString("dddd d MMMM yyyy 'at' HH:mm", CultureInfo.GetCultureInfo("en-GB"));
    }

    private async Task<string> MoneyAsync(decimal amount, CancellationToken ct)
    {
        var currency = await settings.CurrencyAsync(ct);
        var figure = amount.ToString("0.00", CultureInfo.InvariantCulture);
        return currency == "EUR" ? $"€{figure}" : $"{currency} {figure}";
    }
}
