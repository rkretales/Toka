using System.Globalization;
using Microsoft.AspNetCore.DataProtection;
using Toka.Api.Common;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Email;

namespace Toka.Api.Features.Catering;

/// <summary>Catering emails in the client's language. Sent after the change is saved; a mail failure is logged, not thrown.</summary>
public sealed partial class CateringEmails(IEmailSender sender, EmailOptions options, RestaurantSettingsReader settings, IDataProtectionProvider protection, ILogger<CateringEmails> logger)
{
    private readonly IDataProtector _tokens = protection.CreateProtector("Toka.ManageLinks");

    /// <summary>Encrypts a Manage Link token so later emails can carry the link again.</summary>
    public string Protect(string token) => _tokens.Protect(token);

    public Task SendEnquiryReceivedAsync(CateringEvent e, CancellationToken ct)
    {
        var (subject, body) = e.Language == "ja"
            ? ($"ケータリングのお問い合わせを承りました（{e.Reference}）",
               $"{e.GuestName} 様\n\n{Date(e)}、{e.Guests}名様のケータリングのお問い合わせありがとうございます。\n2営業日以内にお見積もりをお送りいたします。\n\n灯花")
            : ($"We have your catering enquiry ({e.Reference})",
               $"Dear {e.GuestName},\n\nThank you for your enquiry for {e.Guests} guests on {Date(e)}.\nWe will send you a quote within two working days.\n\nTōka");
        return SendSafelyAsync(new EmailMessage(e.GuestEmail, subject, body), ct);
    }

    public async Task SendQuoteAsync(CateringEvent e, QuoteVersion version, CancellationToken ct)
    {
        var total = await MoneyAsync(version.Gross, ct);
        var (subject, body) = e.Language == "ja"
            ? ($"お見積もり（{e.Reference}・第{version.Number}版）",
               $"{e.GuestName} 様\n\n{Date(e)}、{version.Guests}名様のお見積もりは合計 {total}（税込）です。\nお見積もりの有効期限は14日間です。ご確認・ご承諾はこちらから：\n{Link(e)}\n\n灯花")
            : ($"Your catering quote ({e.Reference}, version {version.Number})",
               $"Dear {e.GuestName},\n\nYour quote for {version.Guests} guests on {Date(e)} comes to {total}, VAT included.\nIt is valid for 14 days. View and accept it here:\n{Link(e)}\n\nTōka");
        await SendSafelyAsync(new EmailMessage(e.GuestEmail, subject, body), ct);
    }

    public async Task SendConfirmedAsync(CateringEvent e, CancellationToken ct)
    {
        var deposit = await MoneyAsync(e.DepositPaid, ct);
        var due = CateringRules.BalanceDueOn(e.EventDate).ToString("d MMMM yyyy", CultureInfo.InvariantCulture);
        var (subject, body) = e.Language == "ja"
            ? ($"ケータリングのご予約を承りました（{e.Reference}）",
               $"{e.GuestName} 様\n\nご予約金 {deposit} を確かに受領いたしました。残金のお支払い期日は{due}です。\n\n{Link(e)}\n\n灯花")
            : ($"Your catering is confirmed ({e.Reference})",
               $"Dear {e.GuestName},\n\nWe have received your deposit of {deposit}. The balance is due by {due}.\n\n{Link(e)}\n\nTōka");
        await SendSafelyAsync(new EmailMessage(e.GuestEmail, subject, body), ct);
    }

    public async Task SendBalanceReminderAsync(CateringEvent e, decimal balance, CancellationToken ct)
    {
        var amount = await MoneyAsync(balance, ct);
        var due = CateringRules.BalanceDueOn(e.EventDate);
        var (subject, body) = e.Language == "ja"
            ? ($"残金のお支払いのお願い（{e.Reference}）",
               $"{e.GuestName} 様\n\n{Date(e)}のケータリングの残金 {amount} のお支払い期日は{due.ToString("M月d日", CultureInfo.InvariantCulture)}です。\n\n{Link(e)}\n\n灯花")
            : ($"Your catering balance is due soon ({e.Reference})",
               $"Dear {e.GuestName},\n\nThe balance of {amount} for your catering on {Date(e)} is due by {due.ToString("d MMMM", CultureInfo.InvariantCulture)}.\n\n{Link(e)}\n\nTōka");
        await SendSafelyAsync(new EmailMessage(e.GuestEmail, subject, body), ct);
    }

    public async Task SendChangedAsync(CateringEvent e, decimal refunded, CancellationToken ct)
    {
        var refund = await MoneyAsync(refunded, ct);
        var (subject, body) = e.Language == "ja"
            ? ($"ご人数を変更しました（{e.Reference}）",
               $"{e.GuestName} 様\n\n{Date(e)}のケータリングを{e.Guests}名様に変更し、お見積もりを更新いたしました。" + (refunded > 0 ? $"\n{refund} を返金いたします。" : "") + $"\n\n{Link(e)}\n\n灯花")
            : ($"Your catering guest count has changed ({e.Reference})",
               $"Dear {e.GuestName},\n\nYour catering on {Date(e)} is now for {e.Guests} guests, and the quote is updated." + (refunded > 0 ? $" We are refunding {refund}." : "") + $"\n\n{Link(e)}\n\nTōka");
        await SendSafelyAsync(new EmailMessage(e.GuestEmail, subject, body), ct);
    }

    public async Task SendCancelledAsync(CateringEvent e, decimal refunded, CancellationToken ct)
    {
        var refund = await MoneyAsync(refunded, ct);
        var (subject, body) = e.Language == "ja"
            ? ($"ケータリングをキャンセルしました（{e.Reference}）",
               $"{e.GuestName} 様\n\n{Date(e)}のケータリングをキャンセルいたしました。" + (refunded > 0 ? $"\n{refund} を返金いたします。" : "") + "\n\n灯花")
            : ($"Your catering is cancelled ({e.Reference})",
               $"Dear {e.GuestName},\n\nYour catering on {Date(e)} is cancelled." + (refunded > 0 ? $" We are refunding {refund}." : "") + "\n\nTōka");
        await SendSafelyAsync(new EmailMessage(e.GuestEmail, subject, body), ct);
    }

    private string Link(CateringEvent e) =>
        e.ProtectedManageToken.Length == 0 ? "" : $"{options.SiteBaseUrl.TrimEnd('/')}/catering/quote/{_tokens.Unprotect(e.ProtectedManageToken)}";

    private static string Date(CateringEvent e) =>
        e.Language == "ja"
            ? e.EventDate.ToString("yyyy年M月d日", CultureInfo.InvariantCulture)
            : e.EventDate.ToString("dddd d MMMM yyyy", CultureInfo.InvariantCulture);

    private async Task<string> MoneyAsync(decimal amount, CancellationToken ct) =>
        new Common.Money(amount, await settings.CurrencyAsync(ct)).ToDisplay();

    private async Task SendSafelyAsync(EmailMessage message, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(message.To))
        {
            return;
        }

        try
        {
            await sender.SendAsync(message, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            LogSendFailed(logger, message.Subject, ex);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not send email \"{Subject}\"")]
    private static partial void LogSendFailed(ILogger logger, string subject, Exception exception);
}
