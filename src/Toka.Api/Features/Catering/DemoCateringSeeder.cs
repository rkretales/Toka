using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Catering;

/// <summary>The demo restaurant's three Catering Packages, each made of Dishes from the demo menu so Quotes carry a cost.</summary>
public static class DemoCateringSeeder
{
    private sealed record DemoPackage(string En, string Ja, string DescriptionEn, string DescriptionJa, decimal PricePerGuest, int MinGuests, string[] Dishes);

    private static readonly DemoPackage[] Packages =
    [
        new("Sushi platters", "寿司盛り合わせ", "Nigiri and vegetable maki on lacquered trays, for sharing at a reception.", "握りと野菜巻きを漆の盆に。レセプション向け。",
            38m, 10, ["Nigiri platter, twelve pieces", "Vegetable maki platter"]),
        new("Bento lunch", "懐石弁当", "One kaiseki bento per guest with red miso soup, delivered for a seated lunch.", "懐石弁当と赤出汁をお一人様ずつ。",
            42m, 10, ["Kaiseki bento", "Red miso soup"]),
        new("Counter pop-up", "出張カウンター", "Two of our chefs and a cypress counter in your space: sashimi, nigiri and a sweet.", "料理人二名と檜のカウンターを出張。お造り、握り、甘味。",
            145m, 12, ["Sashimi, five kinds", "Nigiri, per pair", "Warabi mochi"]),
    ];

    public static async Task SeedAsync(TokaDbContext db, CancellationToken ct)
    {
        if (await db.CateringPackages.AnyAsync(ct))
        {
            return;
        }

        var dishes = await db.Dishes.AsNoTracking().ToDictionaryAsync(d => d.Name.En, d => d.Id, ct);
        var order = 0;
        foreach (var p in Packages)
        {
            db.CateringPackages.Add(new CateringPackage
            {
                Name = new LocalizedText(p.En, p.Ja),
                Description = new LocalizedText(p.DescriptionEn, p.DescriptionJa),
                PricePerGuest = p.PricePerGuest,
                VatCategoryCode = VatCategory.Food,
                MinGuests = p.MinGuests,
                DishIds = [.. p.Dishes.Where(dishes.ContainsKey).Select(name => dishes[name])],
                SortOrder = order++,
            });
        }

        await db.SaveChangesAsync(ct);
    }
}
