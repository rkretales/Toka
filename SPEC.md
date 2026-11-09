# Tōka platform spec

Vocabulary is defined in [GLOSSARY.md](GLOSSARY.md); decisions and their reasons are in [docs/adr](docs/adr). This file states what the system does.

## Product

Tōka (灯花) is a fictional high-end Japanese restaurant in an unnamed EU city. It has a kaiseki Dining Room, two Tatami Rooms and an eight-seat omakase Counter, and sells online for Delivery and Takeaway and through Catering. Guests use the public site in English or Japanese. Staff use the staff app in English.

## Roles

| Capability | Manager | Host | Kitchen |
|---|:-:|:-:|:-:|
| Settings, VAT Categories, Delivery Zones, Users | ✓ | | |
| Menu, Set Menus, Drinks | ✓ | | |
| Ingredients, Recipes, Margin Alerts | ✓ | | |
| Bookings, floor plan, Waitlist, Walk-ins | ✓ | ✓ | |
| Close a Bill | ✓ | ✓ | |
| Guest Profiles (without spend) | ✓ | ✓ | |
| Guest spend, merge, export, Anonymisation | ✓ | | |
| Kitchen Screen, mark Sold Out | ✓ | | ✓ |
| Orders (list) | ✓ | | |
| Orders (reject and refund, R37) | ✓ | | ✓ |
| Catering Enquiries, Quotes, Events | ✓ | | |
| Dashboards, menu engineering | ✓ | | |

Guests have no accounts. A Manage Link authorises one Booking or Quote (ADR 0006).

## Settings (seeded demo values)

- Currency EUR; time zone `Europe/Amsterdam` (any IANA zone works); prices VAT-inclusive.
- VAT Categories: Food 9%, Non-alcoholic drink 9%, Alcohol 21%, Delivery Fee 9%.
- Services (a fixed weekly pattern in `ServiceSchedule.Standard`): Lunch Thu–Sun 12:00–14:30, last booking 13:30. Dinner Tue–Sun 18:00–22:00, last booking 21:30. Closed Monday.
- Closures (Managers, `/api/staff/closures`): a whole day, or one Service on a date.

## Rules

### Money and VAT
- R1. Prices are Gross. Per line: `net = round(gross / (1 + rate), 2)`, `vat = gross − net`. Totals are sums of lines (ADR 0003).
- R2. Food Cost % = Dish Cost ÷ Net Price.

### Menu
- R3. Every Dish has a VAT Category, a Gross Price, zero or more of the 14 Allergens, EN and JA name and description, and flags for which Channels sell it.
- R4. A Set Menu has ordered Courses, each served by one Dish. Its Allergens are the union of its Courses' Allergens.
- R5. A Sold Out Dish is hidden from the online menu and rejected by Order submission until the next day or until cleared.

### Costing
- R6. An Ingredient's price on date D is the latest Price History entry effective on or before D.
- R7. Usable unit cost = purchase unit price ÷ Yield. A Recipe line costs quantity × usable unit cost.
- R8. A Prep Recipe costs per unit of its output quantity. Recipes can use Prep Recipes one level deep; a Prep Recipe cannot use a Prep Recipe.
- R9. A Set Menu's Dish Cost is the sum of its Courses' Dish Costs. A Drink by the glass costs bottle cost ÷ pours: its Recipe uses 1/pours of the bottle Ingredient (1/7 for a 100 ml glass from 720 ml).
- R10. Every sold line stores a Cost Snapshot (ADR 0004).
- R11. A Margin Alert exists while a Dish's current Food Cost % exceeds its Target Food Cost % (category default: Food 30%, Drink 25%; per-Dish override). Saving a price returns the Dishes it would push over target before it is confirmed.

### Bookings
- R12. Bookings open 60 days ahead and close online 2 hours before the start time. Hosts may override both limits.
- R13. Dining Room: start times every 15 minutes up to the last booking time; a booking occupies its Table for 2½ hours at Dinner and 2 hours at Lunch. Online Party Size is 1–6; the allocator assigns the smallest free Table that seats the party. Staff may combine Tables.
- R14. Counter: Seatings at 18:00 and 20:45 on Dinner days, 8 seats each, 1–4 seats per Booking, 2½ hours. A Booking declaring a fish, crustacean or mollusc Allergy cannot be made online at the Counter.
- R15. Tatami Room: 4–10 guests, booked whole for 3 hours, Minimum Spend €600 net.
- R16. Capacity is enforced by PostgreSQL (ADR 0002). Concurrent requests for the last capacity produce exactly one Booking; the others get 409.
- R17. Deposit: €50 per guest at the Counter and in Tatami Rooms; €30 per guest for Dining Room parties of 7 or more (staff-made). No Deposit otherwise.
- R18. A Booking needing a Deposit is Pending Payment until paid and holds capacity for 15 minutes; then it lapses and frees capacity.
- R19. Cancellation Policy: cancel more than 48 hours before start → full refund. Within 48 hours, or No-show → forfeited. Deposit Lock happens at start − 48h; rescheduling after Deposit Lock keeps the Deposit non-refundable.
- R20. Changing Party Size: increase → pay the extra Deposit; decrease before Deposit Lock → refund the difference; after → no refund.
- R21. A Booking can be marked No-show only 30 minutes after its start time.
- R22. Booking status: PendingPayment → Confirmed → Arrived → Seated → Completed; Confirmed → Cancelled / NoShow; PendingPayment → Lapsed.
- R23. A Waitlist Entry is for a date, Service, Area and Party Size. When a cancellation frees matching capacity, hosts are notified; the entry is never converted automatically.
- R24. A host is warned, not blocked, when the same Guest already has a Booking that day.

### Floor and Bills
- R25. Closing a Bill records lines (Dish, quantity, Gross Price, VAT, Cost Snapshot) and the payment total, and completes the Booking. A Tatami Room Bill below Minimum Spend adds a shortfall line.
- R26. A Walk-in is recorded as a Seated Booking without a Deposit.

### Guests
- R27. Bookings, Orders and Catering Events attach to the Guest Profile with the same normalised email; one is created if none exists.
- R28. Regular is applied while a Guest has 5 or more completed visits in the last 12 months. VIP and Press are set by staff.
- R29. Profile Allergies pre-fill new Bookings; Booking Allergies are shown on the floor plan.
- R30. Merging two Guest Profiles moves all history to the surviving profile.
- R31. Export returns the profile and its history as JSON. Anonymisation follows ADR 0007 and is irreversible.

### Online orders
- R32. Fulfilment Slots are quarter hours from 17:00 to 21:30, Tue–Sun, for today and the next 7 days; a Closure of the day or of Dinner removes them. Orders can be placed at any hour for a slot at least 30 min (Takeaway) or 45 min (Delivery) away. The guest chooses ASAP (the first such slot) or a slot; each slot takes at most 10 Orders.
- R33. Delivery Zones (demo): 0–3 km Minimum Order €35, fee €4.50; 3–6 km €50, €6.50; 6–9 km €70, €8.50. Free delivery from €80. Beyond 9 km: no delivery.
- R34. An Order containing Alcohol requires an over-18 confirmation.
- R35. The server prices every Basket. Submission carries the Basket total the guest saw; if any price, availability or fee differs, it returns 409 with the re-priced Basket, which the client compares with what it showed.
- R36. Submission requires an `Idempotency-Key` header. Repeats with the same key and body return the original Order; the same key with a different body returns 422.
- R37. Order status: PendingPayment → Placed → Accepted → Preparing → Ready → OutForDelivery (Delivery) → Completed, or Ready → Completed (Takeaway). Placed/Accepted → Rejected (refund; the Kitchen may reject). PendingPayment → Lapsed when the payment window (10 min) ends. Status changes reach the Kitchen Screen and the guest's tracking page live.

### Catering
- R38. A Catering Enquiry needs an event date at least 5 days ahead and at least 10 guests (or the chosen Package's minimum, if higher); above 300 guests the client is asked to call.
- R39. A Quote has Quote Versions; only the latest can be accepted, and acceptance names the Version the client saw. A Quote Version expires 14 days after it is sent, or 72 hours before the event if that is sooner; no Version is sent after that point.
- R40. Accepting pays a Catering Deposit of 30% of the Quote total and confirms the Catering Event. The Balance is due 7 days before the event; the client is reminded once, 3 days before it is due, and staff see an unpaid Balance as overdue after the due date.
- R41. Guest count can change until 72 hours before the event; a change re-prices the Quote as a new Version at the agreed unit prices, keeping the Deposit. A paid Balance above the new total is refunded. Quotes with more than one Package are changed by staff.
- R42. Cancellation more than 14 days before → Deposit refunded; later → forfeited. A paid Balance is always refunded. The client can cancel until the event starts; staff until it is Delivered.
- R43. Catering Event status: Enquiry → Quoted → Confirmed → BalancePaid → Delivered → Completed; any state before Delivered → Cancelled; Quoted → Expired, and a new Version makes an Expired event Quoted again. A guest-count change moves BalancePaid back to Confirmed when a Balance is due again, and Confirmed to BalancePaid when what is paid covers the new total. The Manage Link works until 7 days after the event.

### Reporting
- R44. All revenue figures are net unless labelled. Periods are compared with the previous period of equal length.
- R45. Overview: net revenue by day, Channel and Service; Covers; spend per Cover (dine-in net ÷ Covers); average Order value; Food Cost % (Cost Snapshots ÷ net of the costed lines, delivered catering included); No-show rate (No-shows ÷ Bookings due, where a Booking is due once its time has passed unless it was cancelled, lapsed or a Walk-in); repeat-guest rate (Guests with ≥2 dine-in visits in period ÷ Guests with ≥1); top Dishes by quantity and revenue; busiest hours heatmap (weekday × hour); catering pipeline value by status and Quote conversion rate, over events from the period's start onward, upcoming ones included. A paid Order counts once Placed; catering earns revenue on its date once Delivered.
- R46. Menu engineering: for each Dish over a period, popularity (share of units sold in its Menu Section) and average Contribution Margin from its Cost Snapshots, split into Stars, Ploughhorses, Puzzles and Dogs against the section's even share and average margin. A Dish on the menu that sold nothing is a Dog; a section with one Dish is not classed.

## API contract

JSON over HTTP under `/api`. Errors are RFC 9457 ProblemDetails (`application/problem+json`) with a `code` extension (for example `booking.capacity_taken`) and `errors` for validation. Staff endpoints need a Role cookie; unauthenticated → 401, wrong Role → 403. Times are ISO 8601 with offset; money is `{ "amount": 12.50, "currency": "EUR" }`.

| Area | Endpoints |
|---|---|
| Public menu | `GET /api/menu?channel=dine-in\|online` |
| Availability | `GET /api/availability?date&area&partySize` · `GET /api/availability/days?area` (open days in the booking window, for the calendar) |
| Bookings | `POST /api/bookings` · `GET/PATCH/DELETE /api/bookings/manage/{token}` |
| Payments (simulated) | `GET /api/payments/{id}` · `POST /api/payments/{id}/approve\|decline` |
| Waitlist | `POST /api/waitlist` |
| Orders | `POST /api/baskets/quote` · `POST /api/orders` · `GET /api/orders/track/{token}` · `GET /api/fulfilment-slots?date&method` |
| Catering | `GET /api/catering/packages` · `POST /api/catering/enquiries` · `GET/PATCH/DELETE /api/catering/quotes/{token}` (view, guest count, cancel) · `POST /api/catering/quotes/{token}/accept` · `POST /api/catering/quotes/{token}/balance` |
| Staff auth | `POST /api/staff/login` · `POST /api/staff/demo-login/{role}` (demo mode only) · `POST /api/staff/logout` · `GET /api/staff/me` |
| Staff users | `GET/POST /api/staff/users` · `POST /api/staff/users/{id}/invitation` · `PUT /api/staff/users/{id}/role` · `POST /api/staff/users/{id}/disable` · `POST /api/staff/users/{id}/enable` · `POST /api/staff/set-password` (anonymous, the invitation link) |
| Staff | `/api/staff/settings` · `/menu/dishes` · `/menu/set-menus` · `/costing/ingredients` · `/costing/recipes` · `/costing/alerts` · `/bookings` · `/floor/{date}` · `/waitlist` · `/bills` · `/guests` · `/orders` · `/kitchen` · `/catering` · `/reports/overview` · `/reports/menu-engineering` |
| Live | SignalR `/hubs/kitchen` (staff), `/hubs/orders` (order tracking), `/hubs/floor` (hosts), `/hubs/menu` (Sold Out) |

## Non-functional

- .NET 10, C# 14, warnings as errors, nullable on. ASP.NET Core Minimal APIs grouped by feature (ADR 0001). EF Core 10 + Npgsql. Aspire 13 runs PostgreSQL (`toka-postgres`), Mailpit (`toka-mailpit`), the API (port 5090) and Vite (port 5174).
- React 19, TypeScript strict, Vite, TanStack Query and Router, Tailwind v4, react-i18next.
- WCAG 2.2 AA: keyboard reachable, visible focus, contrast checked, charts with table alternatives, status never by colour alone; axe checks in component tests.
- Tests: xUnit v3 unit tests for rules; integration tests with WebApplicationFactory + Testcontainers PostgreSQL; Vitest + Testing Library for the web app.
- Deterministic demo seed: fixed random seed, 6 months ending today, about 9,000 Covers, 2,500 Orders, 1,200 Guests and 40 Catering Events; tuna and sea bream price rise in month 4. When the newest Bill is more than two days old, the demo's trading history is cleared and generated again up to the new today.
- CI (GitHub Actions): build, test (backend with Docker), web lint/typecheck/test/build. Dockerfile: one image serving API and built SPA.

## Slices (build order)

Each slice is red → green → refactor and ends in one conventional commit. A code review runs after each module.

**1. Foundation**
1. Solution skeleton: Aspire AppHost (PostgreSQL, Mailpit), ServiceDefaults, API with health and ProblemDetails, MigrationService, CI.
2. Staff sign-in: Identity, three Roles, cookie auth, demo logins, `GET /api/staff/me`, Role policies (Host → 403).
3. Web shell: guest layout with EN/JA switch, staff layout, sign-in page with demo buttons.
4. Settings and money: `Money`, VAT extraction, VAT Categories, settings endpoints.

**2. Menu**
5. Dishes with Allergens and VAT Categories (staff CRUD).
6. Set Menus and Drinks.
7. Public menu API and guest menu pages (EN/JA, allergen labels).
8. Sold Out: kitchen toggle, live update of the public menu.

**3. Costing**
9. Ingredients and Price History, CSV import.
10. Recipes, Prep Recipes and Dish Cost at a date.
11. Margin Alerts and price-impact preview.

**4. Bookings**
12. Service schedule, Closures and availability.
13. Dining Room booking with Table allocation and the exclusion constraint.
14. Counter booking with Seating lock and Allergy block.
15. Tatami Room booking.
16. Deposits, simulated payment, Pending Payment lapse.
17. Manage Link: view, change, cancel; Cancellation Policy; confirmation emails.
18. Guest booking flow (UI).

**5. Floor**
19. Day sheet and floor plan; Arrived/Seated/No-show; Walk-ins.
20. Waitlist and cancellation notifications.
21. Close a Bill.

**6. Guest book**
22. Guest Profiles: matching, history, spend, Tags, Regular rule.
23. Merge profiles.
24. Export, Anonymisation, Marketing Consent.

**7. Online ordering**
25. Delivery Zones, geocoder and Basket pricing.
26. Fulfilment Slots.
27. Order submission: idempotency, stale-Basket 409, payment.
28. Kitchen Screen, Order lifecycle and live tracking.
29. Guest ordering flow (UI).

**8. Catering**
30. Catering Packages and Enquiries.
31. Quotes and Quote Versions, sent by Manage Link.
32. Acceptance, Deposit, Balance, guest-count changes, cancellation (API and UI).

**9. Reporting**
33. Demo history generator.
34. Overview report API.
35. Overview dashboard (UI).
36. Menu engineering (API and UI).

**10. Finish**
37. Dockerfile, README, CLAUDE.md, accessibility pass, final review.
