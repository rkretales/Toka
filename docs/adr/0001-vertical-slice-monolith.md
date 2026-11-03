# One API project organised by feature, EF Core used directly

The backend is a single ASP.NET Core Minimal API project. Code is grouped by feature (`Menu`, `Costing`, `Bookings`, `Floor`, `Guests`, `Ordering`, `Catering`, `Reporting`, `Settings`), not by technical layer. Endpoints use `TokaDbContext` directly: there is no MediatR, no repository layer and no separate Application/Domain/Infrastructure projects. Rules worth testing in isolation (pricing, VAT, deposits, capacity, costing, quote lifecycle) are plain classes inside their feature folder with no EF or HTTP dependencies, so unit tests reach them without a database. The restaurant is one product with one database; extra projects and indirection would add ceremony without adding seams that anything varies across.

## Considered Options

- **Clean Architecture with four projects and repositories.** Rejected: `DbContext` is already a unit of work and a repository, and wrapping it hides EF features we rely on (projections, `ExecuteUpdate`, raw SQL for reporting).
- **One project per module.** Rejected for now: feature boundaries are enforced by namespaces plus an architecture test that fails when one feature reaches into another's internals. Splitting stays cheap if it is ever needed.
