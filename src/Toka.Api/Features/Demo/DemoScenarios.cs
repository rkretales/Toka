using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using NpgsqlTypes;
using Toka.Api.Common;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Floor;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Payments;
using Toka.Api.Features.Sales;
using Toka.Api.Features.Settings;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Demo;

/// <summary>One thing to try by hand: what it is, and where to go to try it.</summary>
public sealed record Scenario(string Group, string Title, string Detail, string Reference, string Path);

/// <summary>
/// Hand-testing data for the demo, on top of the generated history: a service in full swing today
/// (even on a day Tōka is closed), and a Booking, Order and Catering Event in every status, each
/// with a fixed guest link. Scenario rows carry TEST references (TK-TEST01, TO-TEST01, TC-TEST01)
/// and test.example.com addresses, so a reset can find and replace exactly them.
/// </summary>
public sealed class DemoScenarios(TokaDbContext db, RestaurantClock clock, RestaurantSettingsReader settings, TimeProvider time, IDataProtectionProvider protection)
{
    public const string MarkerReference = "TK-TEST01";

    /// <summary>
    /// A scenario's reference. Generated references never contain 0 or 1, so TEST followed by two
    /// digits starting 0 or 1 cannot be a real Booking, Order or Event.
    /// </summary>
    public const string ReferencePattern = "^T[KOC]-TEST[01][0-9]$";

    /// <summary>Serialises resets, so a sweep and a Testing page that both find the scenarios missing do not collide.</summary>
    private const long ResetLock = 0x746f6b61_64656d6f; // "tokademo"

    /// <summary>
    /// A held deposit or order payment waits this long instead of the real 10–15 minutes, so the
    /// "awaiting payment" scenarios can still be tried later in the day (an order's, no later than its slot).
    /// </summary>
    private static readonly TimeSpan HeldPaymentFor = TimeSpan.FromDays(1);
    private const string EmailDomain = "test.example.com";

    private readonly IDataProtector _manageLinks = protection.CreateProtector("Toka.ManageLinks");
    private readonly IDataProtector _trackingLinks = protection.CreateProtector("Toka.TrackingLinks");

    /// <summary>Whether today's scenarios are in place; false after midnight or after the history was regenerated.</summary>
    public async Task<bool> AreCurrentAsync(CancellationToken ct)
    {
        var today = await clock.TodayAsync(ct);
        var zone = await clock.TimeZoneAsync(ct);
        var dayStart = Availability.ToInstant(today, TimeOnly.MinValue, zone);
        return await db.Bookings.AnyAsync(b => b.Reference == MarkerReference && b.StartsAt >= dayStart && b.StartsAt < dayStart.AddDays(1), ct);
    }

    /// <summary>
    /// Removes every scenario row and writes them again for today; returns the guide. Without
    /// <paramref name="force"/> it only writes when today's scenarios are missing.
    /// </summary>
    public async Task<IReadOnlyList<Scenario>> ResetAsync(CancellationToken ct, bool force = true)
    {
        var now = time.GetUtcNow();
        var today = await clock.TodayAsync(ct);
        var zone = await clock.TimeZoneAsync(ct);
        var currency = await settings.CurrencyAsync(ct);
        var menu = await MenuAsync(currency, ct);

        await db.InTransactionAsync(async (_, cancellation) =>
        {
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({ResetLock})", cancellation);
            if (!force && await AreCurrentAsync(cancellation))
            {
                return true; // another reset got here first
            }

            await RemoveAsync(cancellation);
            db.ChangeTracker.Clear();
            var writer = new Writer(this, db, menu, now, today, zone, currency);
            await writer.WriteAsync(cancellation);
            await db.SaveChangesAsync(cancellation);
            return true;
        }, ct);
        db.ChangeTracker.Clear();
        return await GuideAsync(ct);
    }

    /// <summary>The guide for the scenarios as they are now (statuses move on as people test).</summary>
    public async Task<IReadOnlyList<Scenario>> GuideAsync(CancellationToken ct)
    {
        if (!await AreCurrentAsync(ct))
        {
            return await ResetAsync(ct, force: false);
        }

        var bookings = await db.Bookings.AsNoTracking().Where(b => Regex.IsMatch(b.Reference, ReferencePattern)).OrderBy(b => b.Reference).ToListAsync(ct);
        var orders = await db.Orders.AsNoTracking().Where(o => Regex.IsMatch(o.Reference, ReferencePattern)).OrderBy(o => o.Reference).ToListAsync(ct);
        var events = await db.CateringEvents.AsNoTracking().Where(e => Regex.IsMatch(e.Reference, ReferencePattern)).OrderBy(e => e.Reference).ToListAsync(ct);
        var zone = await clock.TimeZoneAsync(ct);
        var today = await clock.TodayAsync(ct);

        return
        [
            .. bookings.Select(b =>
            {
                var local = TimeZoneInfo.ConvertTime(b.StartsAt, zone);
                var when = DateOnly.FromDateTime(local.DateTime) == today ? $"today {local:HH:mm}" : $"{local:ddd d MMM HH:mm}";
                var path = b.Status == BookingStatus.PendingPayment && b.DepositPaymentId is { } payment ? $"/pay/{payment}" : $"/booking/{_manageLinks.Unprotect(b.ProtectedManageToken)}";
                return new Scenario(DateOnly.FromDateTime(local.DateTime) == today ? "Today's service" : "Bookings", $"{Label(b.Status)}: {AreaName(b.Area)}, {b.PartySize} guests, {when}", b.GuestName, b.Reference, path);
            }),
            .. orders.Select(o => new Scenario("Orders", $"{Label(o.Status)}: {(o.Method == FulfilmentMethod.Delivery ? "delivery" : "takeaway")} at {TimeZoneInfo.ConvertTime(o.SlotStartsAt, zone):HH:mm}", o.GuestName, o.Reference,
                o.Status == OrderStatus.PendingPayment && o.PaymentId is { } payment ? $"/pay/{payment}" : $"/order/{_trackingLinks.Unprotect(o.ProtectedTrackingToken)}")),
            .. events.Select(e => new Scenario("Catering", $"{Label(e.Status)}: {e.Guests} guests on {e.EventDate:ddd d MMM}", e.GuestName, e.Reference,
                e.ProtectedManageToken == "" ? $"/staff/catering/{e.Id}" : $"/catering/quote/{_manageLinks.Unprotect(e.ProtectedManageToken)}")),
        ];
    }

    private async Task RemoveAsync(CancellationToken ct)
    {
        await db.Database.ExecuteSqlRawAsync(
            """
            DELETE FROM payments WHERE subject_id IN (
                SELECT id FROM bookings WHERE reference ~ '^TK-TEST[01][0-9]$'
                UNION SELECT id FROM orders WHERE reference ~ '^TO-TEST[01][0-9]$'
                UNION SELECT id FROM catering_events WHERE reference ~ '^TC-TEST[01][0-9]$');
            DELETE FROM bills WHERE booking_id IN (SELECT id FROM bookings WHERE reference ~ '^TK-TEST[01][0-9]$');
            DELETE FROM booking_assignments WHERE booking_id IN (SELECT id FROM bookings WHERE reference ~ '^TK-TEST[01][0-9]$');
            DELETE FROM bookings WHERE reference ~ '^TK-TEST[01][0-9]$';
            DELETE FROM orders WHERE reference ~ '^TO-TEST[01][0-9]$';
            DELETE FROM catering_events WHERE reference ~ '^TC-TEST[01][0-9]$';
            DELETE FROM waitlist_entries WHERE email LIKE '%@test.example.com';
            """,
            ct);
    }

    private async Task<DemoMenu> MenuAsync(string currency, CancellationToken ct)
    {
        var rates = await db.VatCategories.AsNoTracking().ToDictionaryAsync(c => c.Code, c => c.RatePercent, ct);
        var food = rates.GetValueOrDefault(VatCategory.Food);
        var drinkSections = await db.MenuSections.AsNoTracking().Where(s => s.Kind == MenuKind.Drink).Select(s => s.Id).ToListAsync(ct);
        var dishes = (await db.Dishes.AsNoTracking().Where(d => !d.IsArchived && !drinkSections.Contains(d.SectionId)).ToListAsync(ct))
            .OrderBy(d => d.Name.En, StringComparer.Ordinal)
            .Select(d => new DemoDish(d.Id, d.Name.En, d.GrossPrice, rates.TryGetValue(d.VatCategoryCode, out var rate) ? rate : food, d.Channels))
            .ToList();
        var package = await db.CateringPackages.AsNoTracking().Where(p => !p.IsArchived).OrderBy(p => p.SortOrder).FirstOrDefaultAsync(ct);
        return new DemoMenu(dishes, package, rates.GetValueOrDefault(VatCategory.DeliveryFee, food), food);
    }

    private static string Label(Enum status) => status.ToString() switch
    {
        "PendingPayment" => "Awaiting payment",
        "NoShow" => "No-show",
        "OutForDelivery" => "Out for delivery",
        "BalancePaid" => "Balance paid",
        var name => name,
    };

    private static string AreaName(Area area) => area switch
    {
        Area.Counter => "counter",
        Area.TatamiRoom => "tatami room",
        _ => "dining room",
    };

    private sealed record DemoDish(Guid Id, string Name, decimal Gross, decimal VatRate, Channels Channels);

    private sealed record DemoMenu(IReadOnlyList<DemoDish> Dishes, CateringPackage? Package, decimal DeliveryRate, decimal FoodRate);

    /// <summary>Writes one set of scenarios; tables are only given where no other booking holds them.</summary>
    private sealed class Writer(DemoScenarios owner, TokaDbContext _db, DemoMenu menu, DateTimeOffset now, DateOnly today, TimeZoneInfo zone, string currency)
    {
        private List<(Guid Resource, DateTimeOffset From, DateTimeOffset To)> _taken = [];
        private Dictionary<DateTimeOffset, int> _counterSeats = [];
        private int _booking;
        private int _order;
        private int _event;

        public async Task WriteAsync(CancellationToken ct)
        {
            // The guest-link Bookings go on the next day that serves dinner and is not closed.
            var closed = await _db.Closures.AsNoTracking().Where(c => c.Date > today && c.Date <= today.AddDays(14)).Select(c => c.Date).ToListAsync(ct);
            var nextOpen = Enumerable.Range(1, 14).Select(today.AddDays).First(d => d.DayOfWeek != DayOfWeek.Monday && !closed.Contains(d));
            var from = Availability.ToInstant(today, TimeOnly.MinValue, zone);
            var to = Availability.ToInstant(nextOpen.AddDays(8), TimeOnly.MinValue, zone);
            _taken = (await _db.BookingAssignments.AsNoTracking()
                    .Where(a => a.Occupied.LowerBound < to.UtcDateTime && a.Occupied.UpperBound > from.UtcDateTime)
                    .Select(a => new { a.ResourceId, a.Occupied }).ToListAsync(ct))
                .Select(a => (a.ResourceId, new DateTimeOffset(a.Occupied.LowerBound, TimeSpan.Zero), new DateTimeOffset(a.Occupied.UpperBound, TimeSpan.Zero)))
                .ToList();

            // The history may already fill a Counter Seating; a scenario only takes seats that are left.
            _counterSeats = (await _db.Bookings.AsNoTracking()
                    .Where(b => b.Area == Area.Counter && b.StartsAt >= from && b.StartsAt < to && b.Status != BookingStatus.Cancelled && b.Status != BookingStatus.Lapsed)
                    .Select(b => new { b.StartsAt, b.PartySize }).ToListAsync(ct))
                .GroupBy(b => b.StartsAt).ToDictionary(g => g.Key, g => g.Sum(b => b.PartySize));

            TodaysService();
            Upcoming(nextOpen);
            KitchenOrders();
            CateringEvents();
        }

        private void TodaysService()
        {
            AddBooking(today, new(12, 30), Area.DiningRoom, 2, BookingStatus.Completed, "Anna Lindqvist", bill: true);
            AddBooking(today, new(13, 0), Area.DiningRoom, 4, BookingStatus.NoShow, "Pieter Jansen");
            AddBooking(today, new(18, 0), Area.DiningRoom, 2, BookingStatus.Seated, "Sofia Rossi", occasion: "Birthday");
            AddBooking(today, new(18, 15), Area.DiningRoom, 4, BookingStatus.Seated, "Hugo Berger", allergies: Allergens.Sesame);
            AddBooking(today, new(18, 30), Area.DiningRoom, 3, BookingStatus.Arrived, "Mei Nakamura", dietary: "One vegetarian guest.");
            AddBooking(today, new(19, 0), Area.DiningRoom, 2, BookingStatus.Confirmed, "Clara Weber", seating: "By the window, if possible.");
            AddBooking(today, new(19, 30), Area.DiningRoom, 6, BookingStatus.Confirmed, "Jonas Fischer", occasion: "Anniversary");
            AddBooking(today, new(18, 0), Area.Counter, 2, BookingStatus.Seated, "Haruto Sato");
            AddBooking(today, new(20, 45), Area.Counter, 2, BookingStatus.Confirmed, "Lea Moreau");
            AddBooking(today, new(19, 0), Area.TatamiRoom, 6, BookingStatus.Confirmed, "Freya Hansen", occasion: "Team dinner");
            AddBooking(today, new(18, 45), Area.DiningRoom, 2, BookingStatus.Seated, "Walk-in", walkIn: true);

            AddWaiting("Theo Varga", 2, WaitlistStatus.Waiting);
            AddWaiting("Ines Costa", 4, WaitlistStatus.Waiting);
            AddWaiting("Oskar Keller", 2, WaitlistStatus.Contacted);
        }

        private void Upcoming(DateOnly day)
        {
            AddBooking(day, new(19, 0), Area.DiningRoom, 2, BookingStatus.Confirmed, "Elena Novak");
            // A week further on, so cancelling it is before the Deposit Lock and shows the refund.
            AddBooking(day.AddDays(7), new(20, 45), Area.Counter, 2, BookingStatus.Confirmed, "Rafael Silva");
            AddBooking(day, new(19, 0), Area.TatamiRoom, 6, BookingStatus.PendingPayment, "Yui Suzuki");
            AddBooking(day, new(19, 30), Area.DiningRoom, 4, BookingStatus.Cancelled, "Marta Horvat");
        }

        private void AddBooking(DateOnly day, TimeOnly at, Area area, int party, BookingStatus status, string name, bool bill = false, string occasion = "",
            Allergens allergies = Allergens.None, string dietary = "", string seating = "", bool walkIn = false)
        {
            var startsAt = Availability.ToInstant(day, at, zone);
            if (area == Area.Counter && status != BookingStatus.Cancelled)
            {
                if (_counterSeats.GetValueOrDefault(startsAt) + party > CounterSeating.Seats)
                {
                    return;
                }

                _counterSeats[startsAt] = _counterSeats.GetValueOrDefault(startsAt) + party;
            }

            var length = area switch { Area.TatamiRoom => TimeSpan.FromHours(3), Area.Counter => TimeSpan.FromHours(2.5), _ => at.Hour < 16 ? TimeSpan.FromHours(2) : TimeSpan.FromHours(2.5) };
            var deposit = DepositPolicy.For(area, party);
            var token = $"test-booking-{++_booking:00}";
            var booking = new Booking
            {
                Reference = $"TK-TEST{_booking:00}",
                Area = area,
                StartsAt = startsAt,
                EndsAt = startsAt + length,
                PartySize = party,
                Status = status,
                GuestName = name,
                GuestEmail = walkIn ? "" : $"{name.ToLowerInvariant().Replace(' ', '.')}@{EmailDomain}",
                Occasion = occasion,
                Allergies = allergies,
                DietaryNotes = dietary,
                SeatingPreference = seating,
                IsWalkIn = walkIn,
                MadeByStaff = walkIn,
                DepositDue = deposit,
                DepositPaid = status == BookingStatus.PendingPayment ? 0 : deposit,
                DepositLockAt = DepositPolicy.LockFor(startsAt),
                CreatedAt = walkIn ? startsAt : now.AddDays(-3),
                ManageTokenHash = ManageTokens.Hash(token),
                ProtectedManageToken = owner._manageLinks.Protect(token),
            };

            if (status == BookingStatus.PendingPayment)
            {
                booking.DepositPaymentId = AddPayment(PaymentPurpose.BookingDeposit, booking.Id, deposit, $"Deposit for {booking.Reference}").Id;
                booking.PaymentDueBy = now + HeldPaymentFor;
            }
            else if (deposit > 0)
            {
                // Paid, as the guest would have: a refund on cancelling finds this payment.
                booking.DepositPaymentId = AddPayment(PaymentPurpose.BookingDeposit, booking.Id, deposit, $"Deposit for {booking.Reference}", paid: true).Id;
            }

            _db.Bookings.Add(booking);
            if (status is not (BookingStatus.Cancelled or BookingStatus.NoShow) && area != Area.Counter)
            {
                Assign(booking);
            }

            if (bill)
            {
                var lines = Lines(Channels.DineIn, party * 2);
                var closed = new Bill { BookingId = booking.Id, ClosedAt = booking.EndsAt.AddMinutes(-10), PaymentMethod = "card", Covers = party };
                closed.AddLines(lines);
                _db.Bills.Add(closed);
            }
        }

        private void Assign(Booking booking)
        {
            var area = booking.Area;
            var resource = Bookings.Floor.Resources
                .Where(r => r.Area == area && r.Seats >= booking.PartySize)
                .OrderBy(r => r.Seats).ThenBy(r => r.Code, StringComparer.Ordinal)
                .FirstOrDefault(r => _taken.All(t => t.Resource != r.Id || t.To <= booking.StartsAt || t.From >= booking.EndsAt));
            if (resource is null)
            {
                return; // the history already fills the room then; the booking shows without a table
            }

            _taken.Add((resource.Id, booking.StartsAt, booking.EndsAt));
            _db.BookingAssignments.Add(new BookingAssignment
            {
                BookingId = booking.Id,
                ResourceId = resource.Id,
                Occupied = new NpgsqlRange<DateTime>(booking.StartsAt.UtcDateTime, true, booking.EndsAt.UtcDateTime, false),
            });
        }

        private void AddWaiting(string name, int party, WaitlistStatus status) =>
            _db.Waitlist.Add(new WaitlistEntry
            {
                Date = today,
                Service = ServiceSchedule.Dinner,
                Area = Area.DiningRoom,
                PartySize = party,
                Name = name,
                Email = $"{name.ToLowerInvariant().Replace(' ', '.')}@{EmailDomain}",
                Status = status,
                CreatedAt = now.AddHours(-2),
            });

        private void KitchenOrders()
        {
            AddOrder(new(19, 30), FulfilmentMethod.Delivery, OrderStatus.Placed, "Kaito Kobayashi");
            AddOrder(new(19, 0), FulfilmentMethod.Takeaway, OrderStatus.Accepted, "Nora Larsen");
            AddOrder(new(18, 30), FulfilmentMethod.Delivery, OrderStatus.Preparing, "Daniel Keller");
            AddOrder(new(18, 15), FulfilmentMethod.Takeaway, OrderStatus.Ready, "Alma Peeters");
            AddOrder(new(18, 0), FulfilmentMethod.Delivery, OrderStatus.OutForDelivery, "Luca Moretti");
            AddOrder(new(17, 30), FulfilmentMethod.Takeaway, OrderStatus.Completed, "Zofia Nowak");
            AddOrder(new(17, 45), FulfilmentMethod.Delivery, OrderStatus.Rejected, "Sami Brandt");
            AddOrder(new(20, 0), FulfilmentMethod.Takeaway, OrderStatus.PendingPayment, "Rin Yamada");
        }

        private void AddOrder(TimeOnly at, FulfilmentMethod method, OrderStatus status, string name)
        {
            var token = $"test-order-{++_order:00}";
            var delivery = method == FulfilmentMethod.Delivery;
            var lines = Lines(Channels.Online, 3);
            if (delivery)
            {
                lines.Add(SalesPricing.Line(lines.Count + 1, SaleLineKind.DeliveryFee, null, "Delivery fee", 1, 3.5m, menu.DeliveryRate, null, currency));
            }

            var order = new Order
            {
                Reference = $"TO-TEST{_order:00}",
                Method = method,
                Status = status,
                SlotStartsAt = Availability.ToInstant(today, at, zone),
                GuestName = name,
                GuestEmail = $"{name.ToLowerInvariant().Replace(' ', '.')}@{EmailDomain}",
                GuestPhone = "+00 600 000 000",
                Street = delivery ? "Lantern Lane 12" : "",
                Postcode = delivery ? "1003" : "",
                DistanceKm = delivery ? 2.5 : null,
                IdempotencyKey = $"test-{token}",
                RequestHash = ManageTokens.Hash(token),
                TrackingTokenHash = ManageTokens.Hash(token),
                ProtectedTrackingToken = owner._trackingLinks.Protect(token),
                CreatedAt = now.AddMinutes(-40),
                PlacedAt = status == OrderStatus.PendingPayment ? null : now.AddMinutes(-38),
            };
            order.AddLines(lines);
            if (status == OrderStatus.PendingPayment)
            {
                order.PaymentId = AddPayment(PaymentPurpose.Order, order.Id, order.Gross, $"Order {order.Reference}").Id;
                // Held long enough to try the pay page later in the day, but never past the order's own slot.
                var heldUntil = now + HeldPaymentFor;
                order.PaymentDueBy = order.SlotStartsAt < heldUntil ? order.SlotStartsAt : heldUntil;
            }
            else
            {
                // Paid online; a rejected order has had its refund, as the kitchen's rejection gives.
                order.PaymentId = AddPayment(PaymentPurpose.Order, order.Id, order.Gross, $"Order {order.Reference}", paid: true,
                    refunded: status == OrderStatus.Rejected ? order.Gross : 0m).Id;
            }

            _db.Orders.Add(order);
        }

        private void CateringEvents()
        {
            if (menu.Package is not { } package)
            {
                return;
            }

            AddEvent(package, today.AddDays(16), CateringStatus.Enquiry, "Willow Street School", quoted: false);
            AddEvent(package, today.AddDays(21), CateringStatus.Quoted, "Harbour Hall");
            AddEvent(package, today.AddDays(12), CateringStatus.Confirmed, "The Glasshouse");
            AddEvent(package, today.AddDays(6), CateringStatus.BalancePaid, "Linden Gallery");
            AddEvent(package, today.AddDays(-1), CateringStatus.Delivered, "Quay 4 offices");
            AddEvent(package, today.AddDays(-3), CateringStatus.Completed, "Town Library"); // guest links close a week after the event
            AddEvent(package, today.AddDays(18), CateringStatus.Cancelled, "Riverside Loft");
            AddEvent(package, today.AddDays(9), CateringStatus.Expired, "Old Mill Studios");
        }

        private void AddEvent(CateringPackage package, DateOnly date, CateringStatus status, string venue, bool quoted = true)
        {
            var token = $"test-quote-{++_event:00}";
            var startsAt = Availability.ToInstant(date, new TimeOnly(12, 0), zone);
            var guests = Math.Max(package.MinGuests, 24);
            var e = new CateringEvent
            {
                Reference = $"TC-TEST{_event:00}",
                Status = status,
                EventDate = date,
                StartTime = new TimeOnly(12, 0),
                StartsAt = startsAt,
                Guests = guests,
                Address = venue,
                PackageId = package.Id,
                GuestName = $"{venue} events team",
                GuestEmail = $"events{_event:00}@{EmailDomain}",
                Message = "Two vegetarian guests.",
                CreatedAt = now.AddDays(-10),
            };

            if (quoted)
            {
                // Expired quotes were sent long enough ago to have run out; open ones recently.
                var sentAt = status == CateringStatus.Expired ? now.AddDays(-20) : now.AddDays(-3);
                var version = new QuoteVersion { EventId = e.Id, Number = 1, Guests = guests, SentAt = sentAt, ExpiresAt = CateringRules.QuoteExpiresAt(sentAt, startsAt) };
                version.AddLines(
                [
                    SalesPricing.Line(0, SaleLineKind.CateringPackage, package.Id, package.Name.En, guests, package.PricePerGuest, menu.FoodRate, null, currency),
                    SalesPricing.Line(1, SaleLineKind.Extra, null, "Delivery and set-up", 1, 80m, menu.DeliveryRate, null, currency),
                ]);
                _db.QuoteVersions.Add(version);
                e.ManageTokenHash = ManageTokens.Hash(token);
                e.ProtectedManageToken = owner._manageLinks.Protect(token);

                var deposit = CateringRules.Deposit(version.Gross);
                if (status is CateringStatus.Confirmed or CateringStatus.BalancePaid or CateringStatus.Delivered or CateringStatus.Completed or CateringStatus.Cancelled)
                {
                    e.DepositPaid = deposit;
                    e.ConfirmedAt = sentAt.AddDays(1);
                }

                if (status is CateringStatus.BalancePaid or CateringStatus.Delivered or CateringStatus.Completed)
                {
                    e.BalancePaid = version.Gross - deposit;
                }

                if (status == CateringStatus.Cancelled)
                {
                    e.CancelledAt = now.AddDays(-1);
                    e.Refunded = CateringRules.CancellationRefund(deposit, 0m, startsAt, e.CancelledAt.Value);
                }

                // The payments behind what is paid, so a cancellation or refund finds them.
                if (e.DepositPaid > 0)
                {
                    e.DepositPaymentId = AddPayment(PaymentPurpose.CateringDeposit, e.Id, e.DepositPaid, $"Deposit for {e.Reference}", paid: true, refunded: e.Refunded).Id;
                }

                if (e.BalancePaid > 0)
                {
                    e.BalancePaymentId = AddPayment(PaymentPurpose.CateringBalance, e.Id, e.BalancePaid, $"Balance for {e.Reference}", paid: true).Id;
                }
            }

            _db.CateringEvents.Add(e);
        }

        private Payment AddPayment(PaymentPurpose purpose, Guid subject, decimal amount, string description, bool paid = false, decimal refunded = 0m)
        {
            var payment = new Payment
            {
                Purpose = purpose,
                SubjectId = subject,
                Amount = amount,
                Currency = currency,
                Description = description,
                Status = paid ? PaymentStatus.Approved : PaymentStatus.Pending,
                Method = paid ? "card" : null,
                RefundedAmount = refunded,
                CreatedAt = paid ? now.AddDays(-3) : now,
                CompletedAt = paid ? now.AddDays(-3) : null,
            };
            _db.Payments.Add(payment);
            return payment;
        }

        private List<SaleLine> Lines(Channels channel, int count)
        {
            var dishes = menu.Dishes.Where(d => d.Channels.HasFlag(channel)).ToList();
            return [.. dishes.Take(Math.Min(count, dishes.Count)).Select((d, i) => SalesPricing.Line(i + 1, SaleLineKind.Dish, d.Id, d.Name, 1, d.Gross, d.VatRate, null, currency))];
        }
    }
}
