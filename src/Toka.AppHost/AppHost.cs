var builder = DistributedApplication.CreateBuilder(args);

// Demo mode seeds demo data and enables the one-click staff logins. The password is for the
// seeded demo Users only; it lives in this AppHost configuration so a fresh clone runs as is.
var demoStaffPassword = builder.AddParameter("demo-staff-password", secret: true);

// Container names are prefixed so Toka can run beside other local Aspire apps.
var postgres = builder.AddPostgres("postgres")
    .WithContainerName("toka-postgres")
    .WithDataVolume("toka-postgres-data")
    .WithLifetime(ContainerLifetime.Persistent);
var database = postgres.AddDatabase("toka");

var mail = builder.AddMailPit("mailpit")
    .WithContainerName("toka-mailpit");

var migrations = builder.AddProject<Projects.Toka_MigrationService>("migrations")
    .WithReference(database)
    .WithEnvironment("Demo__Enabled", "true")
    .WithEnvironment("Demo__StaffPassword", demoStaffPassword)
    .WaitFor(database);

var api = builder.AddProject<Projects.Toka_Api>("api")
    .WithReference(database)
    .WithReference(mail)
    .WithEnvironment("Demo__Enabled", "true")
    .WithEnvironment("Demo__Scenarios", "true")
    .WaitForCompletion(migrations)
    .WithHttpHealthCheck("/health");

// Guests and staff reach the app on 5174; Vite proxies /api and /hubs to the API (ADR 0010).
builder.AddViteApp("web", "../toka.web")
    .WithNpm()
    .WithReference(api)
    .WaitFor(api)
    .WithEndpoint("http", endpoint => endpoint.Port = 5174);

builder.Build().Run();
