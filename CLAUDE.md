# Tōka

A fictional Japanese restaurant's platform: guest site (EN/JA), staff app, one .NET 10 API. Read before changing behaviour:

- `SPEC.md` — the rules (R1–R46) and API contract. A behaviour change updates the rule it touches in the same commit.
- `GLOSSARY.md` — the domain language. Name code, tests and UI copy with these terms; its _Avoid_ lists name the words to replace.
- `docs/adr/` — decisions with their reasons. Read the ADR before reworking the area it covers.
- `DESIGN.md` — tokens and UI rules for any web change.

## Working loop

Test-first, one thin slice at a time: a failing test at a public seam (HTTP endpoint, pure rule class, rendered page), then the code that turns it green, then a conventional commit. Integration tests go through HTTP; set up state the way a user would, and assert on responses rather than the database.

## Backend conventions

- Code lives by feature in `src/Toka.Api/Features/<Feature>/`. Endpoints use `TokaDbContext` directly; rules worth testing alone are plain static classes beside them (`CateringRules`, `DepositPolicy`, `OverviewReport`).
- Writes that can race go through `db.InTransactionAsync(...)` and take a row lock (`SELECT … FOR UPDATE`) on the thing being changed. Capacity is enforced by the database (exclusion constraint on table assignments, locked rows for Counter seatings and Fulfilment Slots).
- Emails, SignalR notifications and other side effects run after the commit, and a mail failure is logged, not thrown.
- Errors are ProblemDetails with a `code` (`catering.too_soon`); use `Problems.*`. Enums are kebab-case strings on the wire, in HTTP and SignalR.
- Money is VAT-inclusive per line, split with `SalesPricing.Line` (ADR 0003); every sold line keeps its Cost Snapshot (ADR 0004). Days and hours are restaurant-local: use `RestaurantClock` and `Availability.ToInstant`, never the server's zone.
- Warnings are errors. Analyzer complaints are fixed in code, not suppressed.

## Gotchas

- Stop a running Aspire AppHost before `dotnet test`: it locks the build output.
- Integration tests share one PostgreSQL container and get a fresh database per test class, with a `FakeTimeProvider` starting Tuesday 3 November 2026, 10:00 local. The clock only moves forward: tests that move it use `api.DaysAhead(n)` and `api.MoveTo(date, hour)` so test order does not matter, and move it before signing staff in (cookies expire on the fake clock).
- Run one test class with `dotnet test --project tests/Toka.IntegrationTests -- --filter-class "*CateringEventTests"`.
- After changing an entity, add a migration from `src/Toka.Api`: `dotnet ef migrations add <Name>`.
- Local ports are fixed: API 5090, web 5174. Containers are named `toka-postgres` and `toka-mailpit`.
