namespace Toka.IntegrationTests.Infrastructure;

/// <summary>Creates menu data through the staff API, the way a Manager would.</summary>
public sealed class MenuBuilder(HttpClient manager)
{
    private SectionBody? _section;

    public async Task<SectionBody> SectionAsync(string en = "Kitchen", string ja = "料理", string kind = "food")
    {
        var response = await manager.PostAsJsonAsync("/api/staff/menu/sections", new { name = new { en, ja }, kind }, TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<SectionBody>(TestContext.Current.CancellationToken))!;
    }

    public async Task<DishBody> DishAsync(string en, string ja, string[] allergens, decimal grossPrice = 18m, string vatCategory = "food", string[]? channels = null)
    {
        _section ??= await SectionAsync();
        var response = await manager.PostAsJsonAsync("/api/staff/menu/dishes", new
        {
            sectionId = _section.Id,
            name = new { en, ja },
            grossPrice,
            vatCategory,
            allergens,
            channels = channels ?? ["dine-in", "online"],
        }, TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<DishBody>(TestContext.Current.CancellationToken))!;
    }
}
