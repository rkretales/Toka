namespace Toka.IntegrationTests.Infrastructure;

/// <summary>Request bodies and steps the catering tests share.</summary>
public static class CateringApi
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public static object Enquiry(string date, int guests, string email, Guid? packageId = null) => new
    {
        eventDate = date,
        startTime = "12:00",
        guests,
        packageId,
        address = "Harbour Hall, Quay 4",
        guest = new { name = "Hana Ito", email, phone = "+00 800" },
        message = "Team lunch",
        language = "en",
    };

    public static async Task<Guid> PackageAsync(HttpClient manager, string name, decimal pricePerGuest)
    {
        var response = await manager.PostAsJsonAsync("/api/staff/catering/packages", new
        {
            name = new { en = name, ja = "盛り合わせ" },
            description = new { en = "Nigiri and maki", ja = "握りと巻物" },
            pricePerGuest,
            vatCategory = "food",
            minGuests = 10,
        }, Ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdBody>(Ct))!.Id;
    }

    public static async Task<Guid> EnquireAsync(HttpClient client, HttpClient manager, string date, int guests, string email, Guid? packageId = null)
    {
        var response = await client.PostAsJsonAsync("/api/catering/enquiries", Enquiry(date, guests, email, packageId), Ct);
        response.EnsureSuccessStatusCode();
        var reference = (await response.Content.ReadFromJsonAsync<ReferenceBody>(Ct))!.Reference;
        var events = await manager.GetFromJsonAsync<List<EventIdBody>>("/api/staff/catering", Ct);
        return events!.Single(e => e.Reference == reference).Id;
    }

    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Amsterdam");

    /// <summary>A date some days after the fake clock's today, so a test that moves the clock does not depend on test order.</summary>
    public static string DaysAhead(this TokaApiFactory api, int days) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(api.Clock.GetUtcNow(), Zone).DateTime).AddDays(days).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Moves the fake clock forward to a restaurant-local time; the clock never goes back.</summary>
    public static void MoveTo(this TokaApiFactory api, string date, int hour, int minute = 0)
    {
        var local = DateOnly.Parse(date, System.Globalization.CultureInfo.InvariantCulture).ToDateTime(new TimeOnly(hour, minute));
        api.Clock.Advance(new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(local, Zone)) - api.Clock.GetUtcNow());
    }

    private sealed record IdBody(Guid Id);

    private sealed record ReferenceBody(string Reference);

    private sealed record EventIdBody(Guid Id, string Reference);
}
