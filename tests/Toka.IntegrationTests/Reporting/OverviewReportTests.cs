using System.Text.Json;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Floor;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Sales;
using Toka.Api.Platform.Data;
using Toka.IntegrationTests.Infrastructure;

namespace Toka.IntegrationTests.Reporting;

public sealed class OverviewReportTests(TokaApiFactory api) : IClassFixture<TokaApiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_overview_counts_what_was_sold_on_the_local_day_it_happened()
    {
        await using (var scope = api.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            // 20 October, 23:30 local is 21:30 UTC: still the 20th for the restaurant.
            var late = Visit(db, new DateTimeOffset(2026, 10, 20, 21, 30, 0, TimeSpan.Zero), BookingStatus.Completed, 2, [SalesPricing.Line(1, SaleLineKind.Dish, Guid.NewGuid(), "Wagyu sirloin", 2, 58m, 9m, 20m, "EUR")]);
            Visit(db, new DateTimeOffset(2026, 10, 21, 17, 0, 0, TimeSpan.Zero), BookingStatus.NoShow, 4, null);
            Visit(db, new DateTimeOffset(2026, 10, 21, 17, 0, 0, TimeSpan.Zero), BookingStatus.Cancelled, 2, null);
            AddOrder(db, new DateTimeOffset(2026, 10, 20, 17, 0, 0, TimeSpan.Zero), OrderStatus.Completed, 32.70m);
            AddOrder(db, new DateTimeOffset(2026, 10, 20, 17, 15, 0, TimeSpan.Zero), OrderStatus.Lapsed, 99m);
            AddOrder(db, new DateTimeOffset(2026, 9, 25, 17, 0, 0, TimeSpan.Zero), OrderStatus.Completed, 21.80m); // the previous period
            AddOrder(db, new DateTimeOffset(2026, 10, 25, 22, 30, 0, TimeSpan.Zero), OrderStatus.Completed, 10.90m); // 23:30 on the 25th: after the clocks went back that morning
            await db.SaveChangesAsync(Ct);
            late.ShouldNotBeNull();
        }

        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var report = await manager.GetFromJsonAsync<JsonElement>("/api/staff/reports/overview?from=2026-10-01&to=2026-10-31", Ct);

        var current = report.GetProperty("current");
        current.GetProperty("netRevenue").GetDecimal().ShouldBe(106.42m + 30m + 10m); // wagyu 116 gross → 106.42 net; orders 32.70 → 30.00 and 10.90 → 10.00
        current.GetProperty("byDay").EnumerateArray().Single(d => d.GetProperty("date").GetString() == "2026-10-25").GetProperty("delivery").GetDecimal().ShouldBe(10m);
        current.GetProperty("covers").GetInt32().ShouldBe(2);
        current.GetProperty("noShowRate").GetDecimal().ShouldBe(50.0m); // one no-show of two due; the cancellation was never due
        current.GetProperty("byDay").EnumerateArray().Single(d => d.GetProperty("date").GetString() == "2026-10-20").GetProperty("dineIn").GetDecimal().ShouldBe(106.42m);
        current.GetProperty("byChannel").GetProperty("delivery").GetDecimal().ShouldBe(40m);
        current.GetProperty("foodCostPercent").GetDecimal().ShouldBe(37.6m); // 40 ÷ 106.42
        report.GetProperty("previous").GetProperty("netRevenue").GetDecimal().ShouldBe(20m);
        report.GetProperty("previous").GetProperty("from").GetString().ShouldBe("2026-08-31");
    }

    [Fact]
    public async Task Menu_engineering_classes_each_dish_within_its_section()
    {
        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        var menu = new MenuBuilder(manager);
        var wagyu = await menu.DishAsync("Engineered wagyu", "和牛", [], grossPrice: 58m);
        var tofu = await menu.DishAsync("Engineered tofu", "豆腐", [], grossPrice: 9.50m);
        await using (var scope = api.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TokaDbContext>();
            Visit(db, new DateTimeOffset(2026, 6, 9, 17, 0, 0, TimeSpan.Zero), BookingStatus.Completed, 2,
            [
                SalesPricing.Line(1, SaleLineKind.Dish, wagyu.Id, "Engineered wagyu", 2, 58m, 9m, 25m, "EUR"),
                SalesPricing.Line(2, SaleLineKind.Dish, tofu.Id, "Engineered tofu", 8, 9.50m, 9m, 3m, "EUR"),
            ]);
            await db.SaveChangesAsync(Ct);
        }

        var report = await manager.GetFromJsonAsync<JsonElement>("/api/staff/reports/menu-engineering?from=2026-06-01&to=2026-06-30", Ct);

        var dishes = report.GetProperty("sections")[0].GetProperty("dishes").EnumerateArray().ToDictionary(d => d.GetProperty("name").GetString()!, d => d.GetProperty("class").GetString());
        dishes["Engineered tofu"].ShouldBe("ploughhorse"); // 80% of units, 5.72 margin
        dishes["Engineered wagyu"].ShouldBe("puzzle"); // 20% of units, 28.21 margin
    }

    [Fact]
    public async Task Only_managers_see_reports_and_periods_are_bounded()
    {
        var host = await api.CreateStaffClientAsync(StaffRole.Host);
        (await host.GetAsync("/api/staff/reports/overview", Ct)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        var manager = await api.CreateStaffClientAsync(StaffRole.Manager);
        (await manager.GetAsync("/api/staff/reports/overview?from=2026-10-31&to=2026-10-01", Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await manager.GetAsync("/api/staff/reports/overview?from=2024-01-01&to=2026-10-01", Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await manager.GetAsync("/api/staff/reports/overview", Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private static Booking Visit(TokaDbContext db, DateTimeOffset startsAt, BookingStatus status, int party, SaleLine[]? lines)
    {
        var booking = new Booking
        {
            Reference = Toka.Api.Common.References.New("TK"),
            Area = Area.DiningRoom,
            StartsAt = startsAt,
            EndsAt = startsAt.AddHours(2.5),
            PartySize = party,
            Status = status,
            GuestName = "Report guest",
            GuestEmail = "report@example.com",
            ManageTokenHash = Toka.Api.Common.ManageTokens.Issue().Hash,
            CreatedAt = startsAt.AddDays(-3),
        };
        db.Bookings.Add(booking);
        if (lines is not null)
        {
            var bill = new Bill { BookingId = booking.Id, ClosedAt = booking.EndsAt, PaymentMethod = "card", Covers = party };
            bill.AddLines(lines);
            db.Bills.Add(bill);
        }

        return booking;
    }

    private static void AddOrder(TokaDbContext db, DateTimeOffset slot, OrderStatus status, decimal gross)
    {
        var order = new Order
        {
            Reference = Toka.Api.Common.References.New("TO"),
            Method = FulfilmentMethod.Delivery,
            Status = status,
            SlotStartsAt = slot,
            GuestName = "Report guest",
            GuestEmail = "report@example.com",
            IdempotencyKey = Guid.NewGuid().ToString(),
            RequestHash = "test",
            TrackingTokenHash = Toka.Api.Common.ManageTokens.Issue().Hash,
            CreatedAt = slot.AddHours(-1),
        };
        order.AddLines([SalesPricing.Line(1, SaleLineKind.Dish, Guid.NewGuid(), "Bento", 1, gross, 9m, null, "EUR")]);
        db.Orders.Add(order);
    }
}
