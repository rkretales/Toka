# Tōka 灯花

The platform behind a fictional Japanese restaurant in an unnamed EU city: a kaiseki dining room, two private tatami rooms and an eight-seat omakase counter, with delivery, takeaway and off-site catering.

- **Guest site**, in English and Japanese: the menu with allergens, table booking with deposits, online ordering with live tracking, and catering enquiries with quotes.
- **Staff app**, for Manager, Host and Kitchen roles: floor plan and walk-ins, waitlist, bills, guest book, Kitchen Screen, menu and recipe costing, catering quotes, the reporting dashboards, the orders list, settings and closures, and staff users (invite by email, change role, disable).

It is a portfolio project. The restaurant, its guests and every figure in the demo data are invented.

## Screenshots

The guest site opens on the current micro-season, one of the 72 in the old calendar.

![Guest home on the micro-season 楓蔦黄, Maple leaves and ivy turn yellow](docs/screenshots/guest-home.png)

The host's floor: the room to scale, who is seated, arrived or booked next, the counter and the waitlist.

![Staff floor plan for Thursday 5 November](docs/screenshots/staff-floor.png)

The Kitchen Screen: today's delivery and takeaway orders by stage, with late tickets and ID checks in words.

![Kitchen Screen with orders by stage](docs/screenshots/kitchen-screen.png)

## Run it

You need the .NET 10 SDK, Node 24 and Docker.

```bash
dotnet run --project src/Toka.AppHost
```

Aspire starts PostgreSQL (`toka-postgres`), Mailpit (`toka-mailpit`), the migration service, the API and the Vite dev server:

- The guest site and staff app are at <http://localhost:5174>. Staff sign in at `/staff/sign-in`, where the demo logins sign in as Manager, Host or Kitchen with one click.
- Every email the app sends, from booking confirmations to catering quotes, lands in Mailpit; its address is on the Aspire dashboard.
- Demo mode seeds six months of trading on first run: about 9,000 covers, 2,500 orders, 1,200 guests and 40 catering events, plus the next three weeks of bookings. The seed is deterministic, and it rolls forward when it goes stale: if the newest bill is more than two days old at start-up, the trading history is generated again up to today.
- The staff **Testing** page lists ready-made scenarios with their guest links, and resets them. Every test reference contains TEST.
- Payments are simulated (ADR 0009): the pay page approves or declines, and no real money moves.

## Test it

```bash
dotnet test --solution Toka.slnx
```

```bash
cd src/toka.web && npm ci && npm test
```

The .NET suite has unit tests for the pure rules (pricing, VAT, deposits, capacity, costing, the catering lifecycle, reports) and integration tests. The integration tests drive the real API over HTTP against PostgreSQL in Testcontainers, on a fake clock. The web suite uses Vitest, Testing Library and MSW, with an axe accessibility check on each page. CI (`.github/workflows/ci.yml`) runs both, plus lint, type checking and the production build.

## Build the image

```bash
docker build -t toka .
```

```bash
docker build -t toka-migrations --target migrations .
```

The default target is one image where the API serves the built web app on port 8080 (ADR 0010). The `migrations` target applies migrations and, in demo mode, seeds demo data. Run it before the API.

Configuration, as environment variables:

| Variable | Needed | Purpose |
|---|---|---|
| `ConnectionStrings__toka` | always | PostgreSQL |
| `ConnectionStrings__smtp` | for email | `Endpoint=smtps://host:465;Username=…;Password=…`. With `smtp://` the client upgrades to TLS when offered. Without it, emails are logged, not sent |
| `Email__SiteBaseUrl` | for email | the public address that links in emails point to |
| `Email__From` | optional | sender address |
| `Delivery__Bands__0__FromKm` … `__ToKm`, `__MinimumOrder`, `__Fee`, `Delivery__FreeDeliveryFrom` | optional | delivery zones as distance bands. Without them, the demo bands apply |
| `Demo__Enabled`, `Demo__StaffPassword` | demo only | seeded data and one-click staff logins. Leave off in production |
| `Demo__Scenarios` | demo only | hand-testing data on top of the history: a live service today (even on a closed day), and a booking, order and catering event in every status, listed with their guest links on the staff Testing page |

Behind a TLS-terminating proxy the API reads `X-Forwarded-For` and `X-Forwarded-Proto`. In production it sends HSTS. It rate-limits password sign-in per address, on top of Identity's lockout, and it does not publish its OpenAPI document. In development, Scalar serves that document at `/scalar`.

## How it is built

| Layer | Choice |
|---|---|
| API | ASP.NET Core 10 Minimal APIs, by feature (`src/Toka.Api/Features/*`); no MediatR, no repositories (ADR 0001) |
| Data | EF Core 10 on PostgreSQL; capacity rules enforced by the database (ADR 0002) |
| Local orchestration | .NET Aspire 13: PostgreSQL, Mailpit, migration service, API, Vite |
| Web | React 19, TypeScript, TanStack Router and Query, Tailwind v4, react-i18next, SignalR |
| Auth | ASP.NET Core Identity cookie for staff; guests use Manage Links, never accounts (ADR 0006) |

Decisions worth reading first:

- **Double bookings are impossible, not unlikely.** Table assignments carry a PostgreSQL exclusion constraint over time ranges. Counter seatings and fulfilment slots take row locks. Integration tests fire ten requests at two tables and twelve orders at one slot in parallel, and assert the limits hold.
- **Money is VAT-inclusive, split per line** (ADR 0003). Each sold line also keeps a cost snapshot from the ingredient prices of its day (ADR 0004), so food cost % in the reports doesn't rewrite history when prices change.
- **Orders are idempotent.** Submission carries an `Idempotency-Key`. A retry returns the original order, and a reused key with a different body is refused.
- **Market rules are configuration** (ADR 0005): VAT rates, currency and time zone in the restaurant settings, and delivery zones as distance bands in app configuration. Days and hours are always restaurant-local, including across daylight-saving changes.
- **Erasure is anonymisation** (ADR 0007). Personal data goes, while amounts and lines stay, so the books still balance.

The domain language is in `GLOSSARY.md`, the rules (R1–R46) and the API contract are in `SPEC.md`, and the visual system is in `DESIGN.md`.

## Not done

- Payments are simulated only. A real provider would be a second `IPaymentProvider` adapter.
- Catering quote lines are recorded in English only, like every other sold line.
