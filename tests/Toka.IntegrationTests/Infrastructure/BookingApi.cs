namespace Toka.IntegrationTests.Infrastructure;

public sealed record BookingResponse(
    Guid Id,
    string Reference,
    string Area,
    string Status,
    DateTimeOffset StartsAt,
    int PartySize,
    MoneyBody DepositDue,
    string? ManageToken,
    string? PaymentId);

/// <summary>Makes Bookings through the public API, the way the guest booking page does.</summary>
public static class BookingApi
{
    public static object Request(string area, string date, string time, int partySize, string[]? allergies = null, string email = "guest@example.com") => new
    {
        area,
        date,
        time,
        partySize,
        guest = new { name = "Mika Tanaka", email, phone = "+00 600 000 000" },
        language = "en",
        occasion = "Birthday",
        allergies = allergies ?? [],
        dietaryNotes = "",
        seatingPreference = "",
        notes = "",
    };

    public static Task<HttpResponseMessage> BookAsync(this HttpClient client, string area, string date, string time, int partySize, string[]? allergies = null, string email = "guest@example.com") =>
        client.PostAsJsonAsync("/api/bookings", Request(area, date, time, partySize, allergies, email), TestContext.Current.CancellationToken);

    public static async Task<BookingResponse> BookOkAsync(this HttpClient client, string area, string date, string time, int partySize, string email = "guest@example.com")
    {
        var response = await client.BookAsync(area, date, time, partySize, email: email);
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        return (await response.Content.ReadFromJsonAsync<BookingResponse>(TestContext.Current.CancellationToken))!;
    }
}
