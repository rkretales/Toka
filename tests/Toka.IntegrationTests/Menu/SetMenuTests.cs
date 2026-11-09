using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Menu;

public sealed class SetMenuTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_set_menu_lists_its_courses_in_order_and_declares_every_allergen_they_contain()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(client);
        var sakizuke = await menu.DishAsync("Sesame tofu", "胡麻豆腐", ["sesame", "soybeans"]);
        var mukozuke = await menu.DishAsync("Sea bream sashimi", "鯛の造り", ["fish"]);
        var gohan = await menu.DishAsync("Clay-pot rice", "土鍋ご飯", []);

        var response = await client.PostAsJsonAsync("/api/staff/menu/set-menus", new
        {
            name = new { en = "Autumn kaiseki", ja = "秋の懐石" },
            description = new { en = "Eight courses.", ja = "八品。" },
            kind = "kaiseki",
            grossPricePerGuest = 125m,
            courses = new[]
            {
                new { dishId = mukozuke.Id, courseName = new { en = "Sashimi", ja = "向付" } },
                new { dishId = sakizuke.Id, courseName = new { en = "Appetiser", ja = "先付" } },
                new { dishId = gohan.Id, courseName = new { en = "Rice", ja = "御飯" } },
            },
        }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var setMenu = await response.Content.ReadFromJsonAsync<SetMenuBody>(Ct);
        setMenu!.Courses.Select(c => c.Dish.Name.En).ShouldBe(["Sea bream sashimi", "Sesame tofu", "Clay-pot rice"]);
        setMenu.Courses.Select(c => c.Position).ShouldBe([1, 2, 3]);
        setMenu.Allergens.ShouldBe(["fish", "soybeans", "sesame"]);
        setMenu.GrossPricePerGuest.ShouldBe(new MoneyBody(125m, "EUR"));
        setMenu.NetPricePerGuest.ShouldBe(new MoneyBody(114.68m, "EUR"));
    }

    [Fact]
    public async Task Courses_must_be_served_by_dishes_that_are_on_the_menu()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(client);
        var archived = await menu.DishAsync("Old dish", "古い料理", []);
        await client.DeleteAsync($"/api/staff/menu/dishes/{archived.Id}", Ct);

        var response = await client.PostAsJsonAsync("/api/staff/menu/set-menus", new
        {
            name = new { en = "Omakase", ja = "おまかせ" },
            kind = "omakase",
            grossPricePerGuest = 165m,
            courses = new[] { new { dishId = archived.Id }, new { dishId = Guid.NewGuid() } },
        }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Errors!.Keys.ShouldBe(["courses"]);
    }

    [Fact]
    public async Task A_set_menu_takes_a_vat_category_and_refuses_one_that_does_not_exist()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(client).DishAsync("Sake pairing", "日本酒ペアリング", []);
        object Request(string? vat) => new { name = new { en = "Pairing", ja = "ペアリング" }, kind = "omakase", grossPricePerGuest = 60m, vatCategory = vat, courses = new[] { new { dishId = dish.Id } } };

        var created = await (await client.PostAsJsonAsync("/api/staff/menu/set-menus", Request("alcohol"), Ct)).Content.ReadFromJsonAsync<SetMenuBody>(Ct);
        var unknown = await client.PostAsJsonAsync("/api/staff/menu/set-menus", Request("caviar"), Ct);
        var unsaid = await (await client.PostAsJsonAsync("/api/staff/menu/set-menus", Request(null), Ct)).Content.ReadFromJsonAsync<SetMenuBody>(Ct);

        created!.VatCategory.ShouldBe("alcohol");
        unknown.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await unknown.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Errors!.Keys.ShouldBe(["vatCategory"]);
        unsaid!.VatCategory.ShouldBe("food");
    }

    [Fact]
    public async Task Changing_a_set_menu_replaces_its_courses()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(client);
        var first = await menu.DishAsync("Chawanmushi", "茶碗蒸し", ["eggs"]);
        var second = await menu.DishAsync("Grilled tilefish", "甘鯛の焼物", ["fish"]);
        var created = await (await client.PostAsJsonAsync("/api/staff/menu/set-menus", new
        {
            name = new { en = "Short kaiseki", ja = "小懐石" },
            kind = "kaiseki",
            grossPricePerGuest = 95m,
            courses = new[] { new { dishId = first.Id } },
        }, Ct)).Content.ReadFromJsonAsync<SetMenuBody>(Ct);

        var response = await client.PutAsJsonAsync($"/api/staff/menu/set-menus/{created!.Id}", new
        {
            name = new { en = "Short kaiseki", ja = "小懐石" },
            kind = "kaiseki",
            grossPricePerGuest = 98m,
            courses = new[] { new { dishId = second.Id }, new { dishId = first.Id } },
        }, Ct);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var updated = await response.Content.ReadFromJsonAsync<SetMenuBody>(Ct);
        updated!.Courses.Select(c => c.Dish.Id).ShouldBe([second.Id, first.Id]);
        updated.GrossPricePerGuest.Amount.ShouldBe(98m);
        (await client.GetFromJsonAsync<List<SetMenuBody>>("/api/staff/menu/set-menus", Ct))!
            .Single(s => s.Id == created.Id).Courses.Count.ShouldBe(2);
    }

    [Fact]
    public async Task A_dish_still_served_in_a_set_menu_cannot_be_archived_until_the_set_menu_is()
    {
        var client = await api.CreateStaffClientAsync(StaffRole.Manager);
        var dish = await new MenuBuilder(client).DishAsync("Miso soup", "味噌汁", ["soybeans"]);
        var setMenu = await (await client.PostAsJsonAsync("/api/staff/menu/set-menus", new
        {
            name = new { en = "Lunch set", ja = "昼の膳" },
            kind = "kaiseki",
            grossPricePerGuest = 48m,
            courses = new[] { new { dishId = dish.Id } },
        }, Ct)).Content.ReadFromJsonAsync<SetMenuBody>(Ct);

        var blocked = await client.DeleteAsync($"/api/staff/menu/dishes/{dish.Id}", Ct);
        blocked.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await blocked.Content.ReadFromJsonAsync<ProblemBody>(Ct))!.Code.ShouldBe("menu.dish_in_set_menu");

        (await client.DeleteAsync($"/api/staff/menu/set-menus/{setMenu!.Id}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await client.GetFromJsonAsync<List<SetMenuBody>>("/api/staff/menu/set-menus", Ct))!.ShouldNotContain(s => s.Id == setMenu.Id);
        (await client.DeleteAsync($"/api/staff/menu/dishes/{dish.Id}", Ct)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    private sealed record CourseBody(int Position, TextBody? CourseName, DishBody Dish);

    private sealed record SetMenuBody(Guid Id, TextBody Name, string Kind, MoneyBody GrossPricePerGuest, MoneyBody NetPricePerGuest, string VatCategory, List<string> Allergens, List<CourseBody> Courses);
}
