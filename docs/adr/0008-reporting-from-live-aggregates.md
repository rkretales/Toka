# Dashboards query the operational tables directly

Reports are SQL aggregates (EF Core projections, raw SQL where clearer) over the tables the app writes, with indexes on sale time and Channel. One restaurant produces a few hundred sold lines a day, so months of history aggregate in milliseconds. A separate read model, warehouse or event stream would add a synchronisation problem to solve a performance problem we do not have. Each report has an integration test against fixed data with exact expected figures.
