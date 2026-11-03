using Microsoft.EntityFrameworkCore;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;
using A = Toka.Api.Features.Menu.Allergens;

namespace Toka.Api.Features.Menu;

/// <summary>The demo restaurant's menu: à la carte, bento for delivery, drinks and three Set Menus.</summary>
public static class DemoMenuSeeder
{
    private const Channels Both = Channels.DineIn | Channels.Online;
    private const Channels DineIn = Channels.DineIn;
    private const Channels Online = Channels.Online;

    private sealed record DemoDish(string En, string Ja, string DescriptionEn, string DescriptionJa, decimal Price, A Allergens, Channels Channels, string Vat = VatCategory.Food);

    private sealed record DemoSection(string En, string Ja, MenuKind Kind, DemoDish[] Dishes);

    private static readonly DemoSection[] Sections =
    [
        new("Small dishes", "小鉢", MenuKind.Food,
        [
            new("Sesame tofu", "胡麻豆腐", "Silken sesame cream set with kudzu, fresh wasabi.", "葛で寄せた胡麻豆腐、本山葵。", 9.50m, A.Sesame | A.Soybeans, Both),
            new("Chawanmushi with snow crab", "蟹の茶碗蒸し", "Steamed dashi custard, snow crab, ginkgo.", "ずわい蟹と銀杏の茶碗蒸し。", 14m, A.Eggs | A.Crustaceans | A.Fish | A.Soybeans, DineIn),
            new("Agedashi tofu", "揚げ出し豆腐", "Fried tofu in warm dashi, grated daikon.", "温かい出汁、大根おろし。", 11m, A.Soybeans | A.Gluten | A.Fish, Both),
            new("Seasonal pickles", "季節の香の物", "Three house pickles.", "自家製の漬物三種。", 7m, A.Soybeans, Both),
            new("Edamame", "枝豆", "Steamed and salted.", "塩茹で。", 6m, A.Soybeans, Both),
        ]),
        new("Sashimi", "お造り", MenuKind.Food,
        [
            new("Sea bream, kelp-cured", "鯛の昆布締め", "Cured overnight in kombu.", "一晩昆布で締めた鯛。", 24m, A.Fish | A.Soybeans, DineIn),
            new("Bluefin tuna, lean and medium-fatty", "本鮪 赤身と中トロ", "Two cuts, side by side.", "赤身と中トロの食べ比べ。", 34m, A.Fish | A.Soybeans, DineIn),
            new("Hokkaido scallop", "北海道産帆立", "Raw, with yuzu and sea salt.", "柚子と塩で。", 22m, A.Molluscs | A.Soybeans, DineIn),
            new("Sashimi, five kinds", "お造り五種盛り", "The day's five best fish and shellfish.", "その日の魚介五種。", 46m, A.Fish | A.Molluscs | A.Crustaceans | A.Soybeans, DineIn),
        ]),
        new("Nigiri, per pair", "握り（二貫）", MenuKind.Food,
        [
            new("Salmon nigiri", "鮭握り", "", "", 9m, A.Fish | A.Soybeans, Both),
            new("Sea bream nigiri", "鯛握り", "", "", 10m, A.Fish | A.Soybeans, Both),
            new("Medium-fatty tuna nigiri", "中トロ握り", "", "", 16m, A.Fish | A.Soybeans, DineIn),
            new("Sweet shrimp nigiri", "甘海老握り", "", "", 12m, A.Crustaceans | A.Soybeans, Both),
            new("Sea urchin gunkan", "雲丹軍艦", "", "", 18m, A.Soybeans, DineIn),
        ]),
        new("Grilled and fried", "焼物・揚物", MenuKind.Food,
        [
            new("Black cod, saikyo miso", "銀鱈の西京焼", "Marinated three days in sweet white miso.", "白味噌に三日漬けた銀鱈。", 32m, A.Fish | A.Soybeans, Both),
            new("Wagyu sirloin over charcoal", "和牛サーロイン炭火焼", "Wasabi, soy and sea salt on the side.", "山葵、醤油、塩で。", 58m, A.Soybeans | A.Gluten, DineIn),
            new("Prawn and vegetable tempura", "海老と野菜の天ぷら", "Tentsuyu or matcha salt.", "天つゆ、または抹茶塩で。", 26m, A.Crustaceans | A.Gluten | A.Eggs | A.Soybeans, DineIn),
            new("Chicken thigh yakitori", "鶏もも焼き鳥", "Glazed with house tare.", "自家製のたれ焼き。", 16m, A.Soybeans | A.Gluten, Both),
        ]),
        new("Rice and noodles", "食事", MenuKind.Food,
        [
            new("Clay-pot rice with autumn mushrooms", "きのこの土鍋ご飯", "Cooked to order; serves two. Allow 30 minutes.", "ご注文後に炊き上げます。二人前、約三十分。", 28m, A.Soybeans | A.Fish, DineIn),
            new("Cold soba", "ざる蕎麦", "Buckwheat noodles, dipping sauce.", "つゆでどうぞ。", 15m, A.Gluten | A.Soybeans | A.Fish, DineIn),
            new("Red miso soup", "赤出汁", "", "", 5m, A.Soybeans | A.Fish, Both),
        ]),
        new("Sweets", "甘味", MenuKind.Food,
        [
            new("Warabi mochi", "わらび餅", "Bracken starch jelly, roasted soy flour, black sugar.", "きな粉と黒蜜。", 11m, A.Soybeans, Both),
            new("Matcha ice cream", "抹茶アイスクリーム", "", "", 9m, A.Milk | A.Eggs, DineIn),
            new("Yuzu sorbet", "柚子シャーベット", "", "", 8m, A.None, Both),
        ]),
        new("Bento and platters", "弁当・盛り合わせ", MenuKind.Food,
        [
            new("Kaiseki bento", "懐石弁当", "Nine small dishes from the season's kaiseki, with rice.", "季節の懐石から九品とご飯。", 38m, A.Fish | A.Soybeans | A.Eggs | A.Gluten | A.Sesame, Online),
            new("Salmon and roe bento", "鮭いくら弁当", "Grilled salmon, salmon roe, pickles, rice.", "焼鮭、いくら、香の物、ご飯。", 26m, A.Fish | A.Soybeans, Online),
            new("Chirashi", "ちらし寿司", "Sushi rice topped with the day's sashimi.", "その日のお造りをのせて。", 29m, A.Fish | A.Crustaceans | A.Molluscs | A.Soybeans | A.Eggs, Online),
            new("Nigiri platter, twelve pieces", "握り盛り合わせ 十二貫", "", "", 42m, A.Fish | A.Crustaceans | A.Soybeans, Online),
            new("Vegetable maki platter", "野菜巻き盛り合わせ", "Cucumber, pickled radish, avocado, shiitake.", "胡瓜、沢庵、アボカド、椎茸。", 22m, A.Sesame | A.Soybeans, Online),
        ]),
        new("Sake", "日本酒", MenuKind.Drink,
        [
            new("Junmai daiginjo, glass 100 ml", "純米大吟醸 グラス", "Pear, rice, long dry finish.", "梨のような香り、長い余韻。", 16m, A.None, DineIn, VatCategory.Alcohol),
            new("Junmai daiginjo, bottle 720 ml", "純米大吟醸 四合瓶", "", "", 98m, A.None, Both, VatCategory.Alcohol),
            new("Junmai, warm, carafe 180 ml", "純米 燗 一合", "", "", 14m, A.None, DineIn, VatCategory.Alcohol),
            new("Sake pairing, five glasses", "日本酒ペアリング 五杯", "Chosen to follow the kaiseki.", "懐石に合わせて五杯。", 75m, A.None, DineIn, VatCategory.Alcohol),
        ]),
        new("Wine", "ワイン", MenuKind.Drink,
        [
            new("Riesling, glass", "リースリング グラス", "", "", 13m, A.Sulphites, DineIn, VatCategory.Alcohol),
            new("Champagne, glass", "シャンパーニュ グラス", "", "", 19m, A.Sulphites, DineIn, VatCategory.Alcohol),
        ]),
        new("Tea and soft drinks", "お茶・ソフトドリンク", MenuKind.Drink,
        [
            new("Gyokuro, pot", "玉露", "Shade-grown green tea, brewed at the table.", "席でお淹れします。", 9m, A.None, DineIn, VatCategory.SoftDrink),
            new("Hojicha, pot", "ほうじ茶", "", "", 6m, A.None, Both, VatCategory.SoftDrink),
            new("Yuzu soda", "柚子ソーダ", "", "", 6m, A.None, Both, VatCategory.SoftDrink),
            new("Still or sparkling water, 750 ml", "ミネラルウォーター", "", "", 5.50m, A.None, Both, VatCategory.SoftDrink),
        ]),
    ];

    private static readonly (string En, string Ja, string DescriptionEn, string DescriptionJa, SetMenuKind Kind, decimal Price, (string Dish, string CourseEn, string CourseJa)[] Courses)[] SetMenus =
    [
        ("Autumn kaiseki", "秋の懐石", "Eight courses following the micro-season.", "七十二候に沿った八品。", SetMenuKind.Kaiseki, 125m,
        [
            ("Sesame tofu", "Appetiser", "先付"),
            ("Chawanmushi with snow crab", "Steamed", "蒸物"),
            ("Sea bream, kelp-cured", "Sashimi", "向付"),
            ("Black cod, saikyo miso", "Grilled", "焼物"),
            ("Agedashi tofu", "Fried", "揚物"),
            ("Clay-pot rice with autumn mushrooms", "Rice", "食事"),
            ("Red miso soup", "Soup", "止椀"),
            ("Warabi mochi", "Sweet", "水菓子"),
        ]),
        ("Short kaiseki", "小懐石", "Five courses, for lunch or a lighter evening.", "昼食や軽めの夜に、五品。", SetMenuKind.Kaiseki, 95m,
        [
            ("Sesame tofu", "Appetiser", "先付"),
            ("Sea bream, kelp-cured", "Sashimi", "向付"),
            ("Black cod, saikyo miso", "Grilled", "焼物"),
            ("Clay-pot rice with autumn mushrooms", "Rice", "食事"),
            ("Yuzu sorbet", "Sweet", "水菓子"),
        ]),
        ("Omakase", "おまかせ", "At the counter: the chef's sequence of sashimi and nigiri.", "カウンターにて、板前おまかせの造りと握り。", SetMenuKind.Omakase, 165m,
        [
            ("Sashimi, five kinds", "Sashimi", "お造り"),
            ("Sea bream nigiri", "Nigiri", "握り"),
            ("Medium-fatty tuna nigiri", "Nigiri", "握り"),
            ("Sweet shrimp nigiri", "Nigiri", "握り"),
            ("Sea urchin gunkan", "Nigiri", "握り"),
            ("Red miso soup", "Soup", "止椀"),
            ("Matcha ice cream", "Sweet", "甘味"),
        ]),
    ];

    /// <summary>Seeds the menu once; does nothing if any Menu Section already exists.</summary>
    public static async Task SeedAsync(TokaDbContext db, CancellationToken ct)
    {
        if (await db.MenuSections.AnyAsync(ct))
        {
            return;
        }

        var dishesByName = new Dictionary<string, Dish>();
        foreach (var (section, sectionIndex) in Sections.Select((s, i) => (s, i)))
        {
            var menuSection = new MenuSection { Name = new(section.En, section.Ja), Kind = section.Kind, SortOrder = sectionIndex };
            db.MenuSections.Add(menuSection);
            foreach (var (dish, dishIndex) in section.Dishes.Select((d, i) => (d, i)))
            {
                var entity = new Dish
                {
                    SectionId = menuSection.Id,
                    Name = new(dish.En, dish.Ja),
                    Description = new(dish.DescriptionEn, dish.DescriptionJa),
                    GrossPrice = dish.Price,
                    VatCategoryCode = dish.Vat,
                    Allergens = dish.Allergens,
                    Channels = dish.Channels,
                    SortOrder = dishIndex,
                };
                db.Dishes.Add(entity);
                dishesByName[dish.En] = entity;
            }
        }

        foreach (var menu in SetMenus)
        {
            var setMenu = new SetMenu
            {
                Name = new(menu.En, menu.Ja),
                Description = new(menu.DescriptionEn, menu.DescriptionJa),
                Kind = menu.Kind,
                GrossPricePerGuest = menu.Price,
            };
            setMenu.ReplaceCourses(menu.Courses.Select(c => (dishesByName[c.Dish].Id, (LocalizedText?)new LocalizedText(c.CourseEn, c.CourseJa))));
            db.SetMenus.Add(setMenu);
        }

        await db.SaveChangesAsync(ct);
    }
}
