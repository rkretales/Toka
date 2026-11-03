using System.Globalization;
using NpgsqlTypes;
using Toka.Api.Features.Bookings;
using Toka.Api.Features.Catering;
using Toka.Api.Features.Floor;
using Toka.Api.Features.Guests;
using Toka.Api.Features.Menu;
using Toka.Api.Features.Ordering;
using Toka.Api.Features.Sales;

namespace Toka.Api.Features.Reporting;

/// <summary>Something on the demo menu the history can sell: a Dish or a Set Menu, with what it costs to make each day.</summary>
public sealed record DemoItem(Guid Id, SaleLineKind Kind, string Name, decimal Gross, decimal VatRatePercent, bool IsDrink, bool IsAlcohol, bool DineIn, bool Online, SetMenuKind? SetMenuKind);

public sealed record DemoPackage(Guid Id, string Name, decimal PricePerGuest, decimal VatRatePercent, int MinGuests);

public sealed record DemoCatalogue(IReadOnlyList<DemoItem> Items, IReadOnlyList<DemoPackage> Packages, decimal DeliveryRatePercent, decimal FoodRatePercent);

/// <summary>The ingredient cost of one portion (or one guest's Package) on a date; null when it has no Recipe.</summary>
public delegate decimal? UnitCostOn(Guid itemId, DateOnly on);

public sealed record DemoHistoryData(
    List<GuestProfile> Guests,
    List<Booking> Bookings,
    List<BookingAssignment> Assignments,
    List<Bill> Bills,
    List<Order> Orders,
    List<CateringEvent> CateringEvents,
    List<QuoteVersion> QuoteVersions);

/// <summary>
/// Six months of trading for the demo, from a fixed seed: about 9,000 Covers, 2,500 Orders, 1,200
/// Guests and 40 Catering Events, plus what is booked for the next three weeks. It is pure: the same
/// seed, menu and clock give the same history, and it keeps to the capacity rules the live system
/// enforces (no double-booked table, eight Counter seats, ten Orders a slot).
/// </summary>
public static class DemoHistory
{
    public const int Seed = 20_261_103;
    public const int HistoryDays = 182;
    public const int UpcomingDays = 21;
    public const int GuestPool = 1_200;
    public const int CateringEvents = 40;

    public static DemoHistoryData Generate(DemoCatalogue catalogue, UnitCostOn unitCost, DateTimeOffset now, TimeZoneInfo zone, string currency, int seed = Seed) =>
        new Generator(catalogue, unitCost, now, zone, currency, seed).Run();

    private sealed class Generator(DemoCatalogue catalogue, UnitCostOn unitCost, DateTimeOffset now, TimeZoneInfo zone, string currency, int seed)
    {
        private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

        private static readonly string[] FirstNames =
        [
            "Anna", "Lucas", "Sofia", "Noah", "Emma", "Liam", "Mila", "Jonas", "Clara", "Mateo", "Elena", "Felix", "Ines", "Hugo", "Lea", "Oskar",
            "Marta", "Pieter", "Julia", "Tomas", "Nora", "Rafael", "Ida", "Viktor", "Eva", "Daniel", "Freya", "Luca", "Alma", "Sami", "Zofia", "Theo",
        ];

        private static readonly string[] LastNames =
        [
            "Novak", "Berger", "Jansen", "Rossi", "Lindqvist", "Moreau", "Kowalski", "Fischer", "Costa", "Varga", "Hansen", "Dubois", "Meier", "Silva",
            "Popescu", "Horvat", "Larsen", "Weber", "Moretti", "Nowak", "Keller", "Laine", "Peeters", "Romero", "Brandt", "Sorensen", "Marin", "Kuipers",
        ];

        private static readonly (string First, string Last)[] JapaneseNames =
        [
            ("Haruto", "Sato"), ("Yui", "Suzuki"), ("Sota", "Takahashi"), ("Hina", "Tanaka"), ("Ren", "Watanabe"), ("Aoi", "Ito"), ("Riku", "Yamamoto"),
            ("Mei", "Nakamura"), ("Kaito", "Kobayashi"), ("Sakura", "Kato"), ("Yuto", "Yoshida"), ("Rin", "Yamada"),
        ];

        private static readonly string[] Streets = ["Lantern Lane", "Canal Walk", "Willow Street", "Harbour Road", "Mill Square", "Orchard Way", "Station Street", "Linden Avenue", "Quay Side", "Bell Court"];

        private static readonly string[] Venues = ["Harbour Hall", "The Glasshouse", "Old Mill Studios", "Linden Gallery", "Quay 4 offices", "Town Library", "Riverside Loft", "North Tower, floor 12"];

        private static readonly Allergens[] CommonAllergies = [Allergens.Gluten, Allergens.Milk, Allergens.Sesame, Allergens.Nuts, Allergens.Eggs];

        private readonly Random _rng = new(seed);
        private readonly ServiceSchedule _schedule = ServiceSchedule.Standard([]);
        private readonly HashSet<string> _references = [];
        private readonly Dictionary<(Guid Resource, DateOnly Day), List<(DateTimeOffset From, DateTimeOffset To)>> _occupied = [];
        private readonly Dictionary<DateTimeOffset, int> _counterSeats = [];
        private readonly Dictionary<DateTimeOffset, int> _slotOrders = [];
        private readonly DemoHistoryData _data = new([], [], [], [], [], [], []);
        private readonly DateOnly _today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);

        private IReadOnlyList<DemoItem> Food(bool online = false) => [.. catalogue.Items.Where(i => !i.IsDrink && i.Kind == SaleLineKind.Dish && (online ? i.Online : i.DineIn))];

        private IReadOnlyList<DemoItem> Drinks(bool online = false) => [.. catalogue.Items.Where(i => i.IsDrink && (online ? i.Online : i.DineIn))];

        private DemoItem? SetMenu(SetMenuKind kind, bool premium) =>
            catalogue.Items.Where(i => i.SetMenuKind == kind).OrderBy(i => i.Gross).ThenBy(i => i.Name, StringComparer.Ordinal).ToList() is { Count: > 0 } menus ? (premium ? menus[^1] : menus[0])
            : Food() is { Count: > 0 } food ? food[0] : null;

        public DemoHistoryData Run()
        {
            for (var day = _today.AddDays(-HistoryDays); day <= _today.AddDays(UpcomingDays); day = day.AddDays(1))
            {
                var demand = Demand(day);
                Dining(day, ServiceSchedule.Dinner, 31 * demand);
                Dining(day, ServiceSchedule.Lunch, 15 * demand);
                Counter(day, demand);
                Tatami(day, demand);
                if (day <= _today)
                {
                    Orders(day, demand);
                }
            }

            Catering();
            return _data;
        }

        /// <summary>Busier at the weekend and in December; fewer bookings made yet the further ahead a day is.</summary>
        private double Demand(DateOnly day)
        {
            var weekday = day.DayOfWeek switch
            {
                DayOfWeek.Tuesday => 0.75,
                DayOfWeek.Wednesday => 0.85,
                DayOfWeek.Thursday => 0.95,
                DayOfWeek.Friday => 1.25,
                DayOfWeek.Saturday => 1.35,
                _ => 1.0,
            };
            var season = day.Month switch { 12 => 1.15, 7 or 8 => 0.9, 1 => 0.85, _ => 1.0 };
            var ahead = day > _today ? Math.Max(0.15, 1 - (day.DayNumber - _today.DayNumber) / 24.0) : 1.0;
            return weekday * season * ahead * (0.9 + (_rng.NextDouble() * 0.2));
        }

        private void Dining(DateOnly day, string service, double targetCovers)
        {
            var slots = _schedule.SlotsOn(day, Area.DiningRoom).Where(s => s.Service == service).ToList();
            if (slots.Count == 0)
            {
                return;
            }

            var covers = 0;
            for (var attempt = 0; covers < targetCovers && attempt < 80; attempt++)
            {
                var party = Pick([(1, 5), (2, 52), (3, 13), (4, 20), (5, 5), (6, 5)]);
                var slot = slots[Peak(slots.Count)];
                var startsAt = Availability.ToInstant(day, slot.Start, zone);
                var endsAt = startsAt + slot.Length;
                var table = Bookings.Floor.Resources.Where(r => r.Area == Area.DiningRoom && r.Seats >= party).OrderBy(r => r.Seats).ThenBy(_ => _rng.Next())
                    .FirstOrDefault(r => IsFree(r.Id, day, startsAt, endsAt));
                if (table is null)
                {
                    continue;
                }

                var walkIn = startsAt <= now && _rng.NextDouble() < 0.08;
                var booking = AddBooking(Area.DiningRoom, startsAt, endsAt, party, walkIn);
                if (booking.Status != BookingStatus.Cancelled)
                {
                    Occupy(table.Id, day, booking);
                }

                covers += party;
            }
        }

        private void Counter(DateOnly day, double demand)
        {
            foreach (var seating in _schedule.SlotsOn(day, Area.Counter))
            {
                var startsAt = Availability.ToInstant(day, seating.Start, zone);
                var target = Math.Min(CounterSeating.Seats, (int)Math.Round(6.5 * demand));
                for (var attempt = 0; attempt < 12 && _counterSeats.GetValueOrDefault(startsAt) < target; attempt++)
                {
                    var party = Pick([(1, 15), (2, 60), (3, 10), (4, 15)]);
                    if (_counterSeats.GetValueOrDefault(startsAt) + party > CounterSeating.Seats)
                    {
                        continue;
                    }

                    var booking = AddBooking(Area.Counter, startsAt, startsAt + seating.Length, party, walkIn: false);
                    if (booking.Status != BookingStatus.Cancelled)
                    {
                        _counterSeats[startsAt] = _counterSeats.GetValueOrDefault(startsAt) + party;
                    }
                }
            }
        }

        private void Tatami(DateOnly day, double demand)
        {
            var slots = _schedule.SlotsOn(day, Area.TatamiRoom).Where(s => s.Service == ServiceSchedule.Dinner).ToList();
            if (slots.Count == 0)
            {
                return;
            }

            foreach (var room in Bookings.Floor.Resources.Where(r => r.Area == Area.TatamiRoom))
            {
                var chance = (day.DayOfWeek is DayOfWeek.Friday or DayOfWeek.Saturday ? 0.65 : 0.2) * demand;
                if (_rng.NextDouble() >= chance)
                {
                    continue;
                }

                var slot = slots[Math.Min(slots.Count - 1, 2 + _rng.Next(4))];
                var startsAt = Availability.ToInstant(day, slot.Start, zone);
                var booking = AddBooking(Area.TatamiRoom, startsAt, startsAt + slot.Length, 4 + _rng.Next(7), walkIn: false);
                if (booking.Status != BookingStatus.Cancelled && IsFree(room.Id, day, booking.StartsAt, booking.EndsAt))
                {
                    Occupy(room.Id, day, booking);
                }
            }
        }

        private Booking AddBooking(Area area, DateTimeOffset startsAt, DateTimeOffset endsAt, int party, bool walkIn)
        {
            var guest = walkIn ? null : GuestAt(startsAt.AddDays(-_rng.Next(1, 30)), avoid: area == Area.Counter ? BookingRules.CounterCannotServe : Allergens.None);
            var status = startsAt > now
                ? (_rng.NextDouble() < 0.05 ? BookingStatus.Cancelled : BookingStatus.Confirmed)
                : endsAt > now ? BookingStatus.Seated
                : walkIn ? BookingStatus.Completed
                : _rng.NextDouble() switch { < 0.03 => BookingStatus.NoShow, < 0.10 => BookingStatus.Cancelled, _ => BookingStatus.Completed };
            var deposit = DepositPolicy.For(area, party);
            var booking = new Booking
            {
                Reference = Reference("TK"),
                Area = area,
                StartsAt = startsAt,
                EndsAt = endsAt,
                PartySize = party,
                Status = status,
                GuestName = guest?.Name ?? "Walk-in",
                GuestEmail = guest?.Email ?? "",
                GuestPhone = guest?.Phone ?? "",
                Language = guest?.Language ?? "en",
                Allergies = guest?.Allergies ?? Allergens.None,
                Occasion = _rng.NextDouble() < 0.08 ? (_rng.Next(2) == 0 ? "Birthday" : "Anniversary") : "",
                MadeByStaff = walkIn || _rng.NextDouble() < 0.2,
                IsWalkIn = walkIn,
                GuestId = guest?.Id,
                MarketingConsent = guest?.MarketingConsentAt is not null,
                DepositDue = deposit,
                DepositPaid = deposit,
                DepositLockAt = DepositPolicy.LockFor(startsAt),
                CreatedAt = walkIn ? startsAt : startsAt.AddDays(-_rng.Next(1, 40)),
                ManageTokenHash = Hex(),
            };
            _data.Bookings.Add(booking);
            if (status == BookingStatus.Completed)
            {
                Bill(booking);
            }

            return booking;
        }

        private void Bill(Booking booking)
        {
            var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(booking.StartsAt, zone).DateTime);
            var lunch = ServiceSchedule.ServiceAt(TimeOnly.FromDateTime(TimeZoneInfo.ConvertTime(booking.StartsAt, zone).DateTime)) == ServiceSchedule.Lunch;
            var basket = new Dictionary<Guid, (DemoItem Item, int Quantity)>();
            void Add(DemoItem? item, int quantity)
            {
                if (item is not null)
                {
                    basket[item.Id] = (item, basket.GetValueOrDefault(item.Id).Quantity + quantity);
                }
            }

            switch (booking.Area)
            {
                case Area.Counter:
                    Add(SetMenu(SetMenuKind.Omakase, premium: true), booking.PartySize);
                    break;
                case Area.TatamiRoom:
                    Add(SetMenu(SetMenuKind.Kaiseki, premium: true), booking.PartySize);
                    break;
                default:
                    if (_rng.NextDouble() < 0.5)
                    {
                        Add(SetMenu(SetMenuKind.Kaiseki, premium: !lunch && _rng.NextDouble() < 0.5), booking.PartySize);
                    }
                    else if (Food() is { Count: > 0 } food)
                    {
                        for (var i = 0; i < booking.PartySize * (lunch ? 2 : 3); i++)
                        {
                            Add(food[_rng.Next(food.Count)], 1);
                        }
                    }

                    break;
            }

            var byTheGlass = Drinks().Where(d => d.Gross < 40m).ToList();
            for (var i = 0; i < booking.PartySize && byTheGlass.Count > 0; i++)
            {
                for (var n = _rng.Next(lunch ? 2 : 3); n > 0; n--)
                {
                    Add(byTheGlass[_rng.Next(byTheGlass.Count)], 1);
                }
            }

            if (booking.PartySize >= 2 && _rng.NextDouble() < 0.12 && Drinks().Where(d => d.Gross >= 40m).ToList() is { Count: > 0 } bottles)
            {
                Add(bottles[_rng.Next(bottles.Count)], 1);
            }

            var lines = basket.Values.Select((b, i) => SalesPricing.Line(i + 1, b.Item.Kind, b.Item.Id, b.Item.Name, b.Quantity, b.Item.Gross, b.Item.VatRatePercent, unitCost(b.Item.Id, day), currency)).ToList();
            if (booking.Area == Area.TatamiRoom &&
                BillRules.MinimumSpendShortfallGross(lines.Sum(l => l.Net), BookingRules.TatamiMinimumSpendNet, catalogue.FoodRatePercent) is { } shortfall)
            {
                lines.Add(SalesPricing.Line(lines.Count + 1, SaleLineKind.MinimumSpend, null, "Minimum spend", 1, shortfall, catalogue.FoodRatePercent, null, currency));
            }

            var bill = new Bill { BookingId = booking.Id, ClosedAt = booking.EndsAt.AddMinutes(-10), PaymentMethod = _rng.NextDouble() < 0.85 ? "card" : "cash", Covers = booking.PartySize };
            bill.AddLines(lines);
            _data.Bills.Add(bill);
        }

        private void Orders(DateOnly day, double demand)
        {
            var slots = FulfilmentSlots.On(day);
            if (slots.Count == 0 || Food(online: true).Count == 0)
            {
                return;
            }

            var target = (int)Math.Round(14.5 * demand);
            for (var n = 0; n < target; n++)
            {
                var slot = slots[Peak(slots.Count)];
                var slotStartsAt = Availability.ToInstant(day, slot, zone);
                var createdAt = slotStartsAt.AddMinutes(-_rng.Next(45, 300));
                if (createdAt > now && _rng.NextDouble() < 0.5)
                {
                    // Some guests pre-order for tonight, so the Kitchen Screen has work before service.
                    createdAt = now.AddMinutes(-_rng.Next(5, 600));
                }

                if (createdAt > now || _slotOrders.GetValueOrDefault(slotStartsAt) >= FulfilmentSlots.OrdersPerSlot)
                {
                    continue;
                }

                AddOrder(day, slotStartsAt, createdAt);
            }
        }

        private void AddOrder(DateOnly day, DateTimeOffset slotStartsAt, DateTimeOffset createdAt)
        {
            var delivery = _rng.NextDouble() < 0.6;
            var postcode = 1001 + _rng.Next(9);
            var distance = 0.5 + (postcode - 1001);
            var zoneBand = DeliveryZones.Demo.For(distance);
            var minimum = delivery ? zoneBand!.MinimumOrder : 0m;

            var food = Food(online: true);
            var basket = new Dictionary<Guid, (DemoItem Item, int Quantity)>();
            void Add(DemoItem item) => basket[item.Id] = (item, basket.GetValueOrDefault(item.Id).Quantity + 1);
            for (var i = 1 + _rng.Next(3); i > 0 || basket.Values.Sum(b => b.Item.Gross * b.Quantity) < minimum; i--)
            {
                Add(food[_rng.Next(food.Count)]);
            }

            if (_rng.NextDouble() < 0.15 && Drinks(online: true) is { Count: > 0 } drinks)
            {
                Add(drinks[_rng.Next(drinks.Count)]);
            }

            var lines = basket.Values.Select((b, i) => SalesPricing.Line(i + 1, b.Item.Kind, b.Item.Id, b.Item.Name, b.Quantity, b.Item.Gross, b.Item.VatRatePercent, unitCost(b.Item.Id, day), currency)).ToList();
            if (delivery && DeliveryZones.Demo.FeeFor(zoneBand!, lines.Sum(l => l.Gross)) is var fee and > 0)
            {
                lines.Add(SalesPricing.Line(lines.Count + 1, SaleLineKind.DeliveryFee, null, "Delivery fee", 1, fee, catalogue.DeliveryRatePercent, null, currency));
            }

            var untilSlot = slotStartsAt - now;
            var status = untilSlot <= TimeSpan.Zero
                ? _rng.NextDouble() switch { < 0.02 => OrderStatus.Rejected, < 0.05 => OrderStatus.Lapsed, _ => OrderStatus.Completed }
                : untilSlot < TimeSpan.FromMinutes(20) ? (delivery ? OrderStatus.OutForDelivery : OrderStatus.Ready)
                : untilSlot < TimeSpan.FromMinutes(50) ? OrderStatus.Preparing
                : untilSlot < TimeSpan.FromMinutes(90) ? OrderStatus.Accepted
                : OrderStatus.Placed;
            var guest = GuestAt(createdAt);
            var order = new Order
            {
                Reference = Reference("TO"),
                Method = delivery ? FulfilmentMethod.Delivery : FulfilmentMethod.Takeaway,
                Status = status,
                SlotStartsAt = slotStartsAt,
                GuestId = guest.Id,
                GuestName = guest.Name,
                GuestEmail = guest.Email ?? "",
                GuestPhone = guest.Phone,
                Street = delivery ? $"{Streets[_rng.Next(Streets.Length)]} {1 + _rng.Next(120)}" : "",
                Postcode = delivery ? postcode.ToString(CultureInfo.InvariantCulture) : "",
                DistanceKm = delivery ? distance : null,
                Notes = _rng.NextDouble() < 0.1 ? "Please ring the bell twice." : "",
                AgeConfirmed = basket.Values.Any(b => b.Item.IsAlcohol),
                IdempotencyKey = $"demo-{Hex()[..32]}",
                RequestHash = Hex(),
                TrackingTokenHash = Hex(),
                CreatedAt = createdAt,
                PlacedAt = status == OrderStatus.Lapsed ? null : createdAt.AddMinutes(2),
            };
            order.AddLines(lines);
            _data.Orders.Add(order);
            if (Order.Holding.Contains(status))
            {
                _slotOrders[slotStartsAt] = _slotOrders.GetValueOrDefault(slotStartsAt) + 1;
            }
        }

        /// <summary>Forty events spread from six months ago to seven weeks ahead, at every stage of R43.</summary>
        private void Catering()
        {
            if (catalogue.Packages.Count == 0)
            {
                return;
            }

            var first = _today.AddDays(-170);
            var span = 220;
            for (var n = 0; n < CateringEvents; n++)
            {
                var eventDate = first.AddDays(n * span / CateringEvents + _rng.Next(3));
                var package = catalogue.Packages[_rng.Next(catalogue.Packages.Count)];
                var guests = Math.Max(package.MinGuests, 12 + _rng.Next(70));
                var startTime = _rng.Next(2) == 0 ? new TimeOnly(12, 0) : new TimeOnly(18, 30);
                var startsAt = Availability.ToInstant(eventDate, startTime, zone);
                var createdAt = startsAt.AddDays(-_rng.Next(14, 45));
                if (createdAt > now)
                {
                    createdAt = now.AddDays(-_rng.Next(1, 4));
                }

                var past = startsAt < now;
                var status = past
                    ? _rng.NextDouble() switch { < 0.70 => CateringStatus.Completed, < 0.88 => CateringStatus.Expired, _ => CateringStatus.Cancelled }
                    : _rng.NextDouble() switch { < 0.2 => CateringStatus.Enquiry, < 0.5 => CateringStatus.Quoted, < 0.85 => CateringStatus.Confirmed, _ => CateringStatus.BalancePaid };
                var guest = GuestAt(createdAt);
                var e = new CateringEvent
                {
                    Reference = Reference("TC"),
                    Status = status,
                    EventDate = eventDate,
                    StartTime = startTime,
                    StartsAt = startsAt,
                    Guests = guests,
                    Address = Venues[_rng.Next(Venues.Length)],
                    PackageId = package.Id,
                    GuestName = guest.Name,
                    GuestEmail = guest.Email ?? "",
                    GuestPhone = guest.Phone,
                    Language = guest.Language,
                    Message = _rng.NextDouble() < 0.5 ? "Team lunch; two vegetarians." : "",
                    GuestId = guest.Id,
                    CreatedAt = createdAt,
                };

                if (status != CateringStatus.Enquiry)
                {
                    Quote(e, package, createdAt);
                }

                _data.CateringEvents.Add(e);
            }
        }

        private void Quote(CateringEvent e, DemoPackage package, DateTimeOffset createdAt)
        {
            var sentAt = Earlier(createdAt.AddDays(2), now.AddHours(-2));
            if (e.Status == CateringStatus.Quoted)
            {
                // Still open: sent recently enough that it has not expired, and after the enquiry.
                sentAt = Later(createdAt, now.AddDays(-_rng.Next(1, 6)));
                if (CateringRules.QuoteExpiresAt(sentAt, e.StartsAt) <= now)
                {
                    e.Status = CateringStatus.Expired;
                }
            }

            var versions = _rng.NextDouble() < 0.3 ? 2 : 1;
            QuoteVersion? latest = null;
            for (var number = 1; number <= versions; number++)
            {
                var guests = number == versions ? e.Guests : e.Guests + _rng.Next(-5, 6);
                var lines = new List<SaleLine>
                {
                    SalesPricing.Line(0, SaleLineKind.CateringPackage, package.Id, package.Name, Math.Max(package.MinGuests, guests), package.PricePerGuest, package.VatRatePercent,
                        unitCost(package.Id, DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(sentAt, zone).DateTime)), currency),
                    SalesPricing.Line(1, SaleLineKind.Extra, null, "Delivery and set-up", 1, 60m + (20 * _rng.Next(4)), catalogue.DeliveryRatePercent, null, currency),
                };
                var at = sentAt.AddDays(number - versions);
                latest = new QuoteVersion { EventId = e.Id, Number = number, Guests = guests, SentAt = at, ExpiresAt = CateringRules.QuoteExpiresAt(at, e.StartsAt) };
                latest.AddLines(lines);
                _data.QuoteVersions.Add(latest);
            }

            e.ManageTokenHash = Hex();
            var deposit = CateringRules.Deposit(latest!.Gross);
            switch (e.Status)
            {
                case CateringStatus.Confirmed:
                    e.DepositPaid = deposit;
                    e.ConfirmedAt = Earlier(sentAt.AddDays(1), now.AddHours(-1));
                    break;
                case CateringStatus.BalancePaid or CateringStatus.Completed:
                    e.DepositPaid = deposit;
                    e.BalancePaid = latest.Gross - deposit;
                    e.ConfirmedAt = Earlier(sentAt.AddDays(1), now.AddHours(-1));
                    break;
                case CateringStatus.Cancelled:
                    e.DepositPaid = deposit;
                    e.ConfirmedAt = Earlier(sentAt.AddDays(1), now.AddHours(-1));
                    e.CancelledAt = e.StartsAt.AddDays(-_rng.Next(5, 30));
                    e.Refunded = CateringRules.CancellationRefund(deposit, 0m, e.StartsAt, e.CancelledAt.Value);
                    break;
            }
        }

        /// <summary>A new Guest early on, more and more often a returning one; regulars come back most.</summary>
        private GuestProfile GuestAt(DateTimeOffset at, Allergens avoid = Allergens.None)
        {
            for (var attempt = 0; ; attempt++)
            {
                GuestProfile guest;
                if (_data.Guests.Count < GuestPool && (_data.Guests.Count < 50 || _rng.NextDouble() < 0.24))
                {
                    guest = NewGuest(at);
                }
                else
                {
                    guest = _data.Guests[(int)(_data.Guests.Count * Math.Pow(_rng.NextDouble(), 2.0))];
                }

                if ((guest.Allergies & avoid) == 0 || attempt > 5)
                {
                    return guest;
                }
            }
        }

        private GuestProfile NewGuest(DateTimeOffset at)
        {
            var japanese = _rng.NextDouble() < 0.15;
            var (first, last) = japanese ? JapaneseNames[_rng.Next(JapaneseNames.Length)] : (FirstNames[_rng.Next(FirstNames.Length)], LastNames[_rng.Next(LastNames.Length)]);
            var number = _data.Guests.Count + 1;
            var guest = new GuestProfile
            {
                Name = $"{first} {last}",
                Email = GuestProfile.Normalise($"{first}.{last}.{number}@example.com"),
                Phone = $"+00 6{_rng.Next(10_000_000, 99_999_999)}",
                Language = japanese ? "ja" : "en",
                Allergies = _rng.NextDouble() < 0.08 ? CommonAllergies[_rng.Next(CommonAllergies.Length)] : Allergens.None,
                MarketingConsentAt = _rng.NextDouble() < 0.4 ? at : null,
                CreatedAt = at,
            };
            _data.Guests.Add(guest);
            return guest;
        }

        private static DateTimeOffset Earlier(DateTimeOffset a, DateTimeOffset b) => a < b ? a : b;

        private static DateTimeOffset Later(DateTimeOffset a, DateTimeOffset b) => a > b ? a : b;

        private bool IsFree(Guid resource, DateOnly day, DateTimeOffset from, DateTimeOffset to) =>
            !_occupied.TryGetValue((resource, day), out var spans) || spans.All(s => s.To <= from || s.From >= to);

        private void Occupy(Guid resource, DateOnly day, Booking booking)
        {
            if (!_occupied.TryGetValue((resource, day), out var spans))
            {
                _occupied[(resource, day)] = spans = [];
            }

            spans.Add((booking.StartsAt, booking.EndsAt));
            _data.Assignments.Add(new BookingAssignment
            {
                BookingId = booking.Id,
                ResourceId = resource,
                Occupied = new NpgsqlRange<DateTime>(booking.StartsAt.UtcDateTime, true, booking.EndsAt.UtcDateTime, false),
            });
        }

        /// <summary>An index into a service's slots, weighted to its middle: most guests come at the peak.</summary>
        private int Peak(int count) => Math.Clamp((int)Math.Round((count - 1) * (0.5 + ((_rng.NextDouble() + _rng.NextDouble() - 1) * 0.5))), 0, count - 1);

        private int Pick((int Value, int Weight)[] options)
        {
            var roll = _rng.Next(options.Sum(o => o.Weight));
            foreach (var (value, weight) in options)
            {
                if ((roll -= weight) < 0)
                {
                    return value;
                }
            }

            return options[^1].Value;
        }

        private string Reference(string prefix)
        {
            while (true)
            {
                var reference = prefix + "-" + string.Create(6, _rng, (chars, rng) =>
                {
                    for (var i = 0; i < chars.Length; i++)
                    {
                        chars[i] = Alphabet[rng.Next(Alphabet.Length)];
                    }
                });
                if (_references.Add(reference))
                {
                    return reference;
                }
            }
        }

        private string Hex()
        {
            Span<byte> bytes = stackalloc byte[32];
            _rng.NextBytes(bytes);
            return Convert.ToHexStringLower(bytes);
        }
    }
}
