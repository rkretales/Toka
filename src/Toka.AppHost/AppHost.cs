var builder = DistributedApplication.CreateBuilder(args);

// Container names are prefixed so Tōka can run beside other local Aspire apps.
var postgres = builder.AddPostgres("postgres")
    .WithContainerName("toka-postgres")
    .WithDataVolume("toka-postgres-data")
    .WithLifetime(ContainerLifetime.Persistent);
var database = postgres.AddDatabase("toka");

var mail = builder.AddMailPit("mailpit")
    .WithContainerName("toka-mailpit");

var migrations = builder.AddProject<Projects.Toka_MigrationService>("migrations")
    .WithReference(database)
    .WaitFor(database);

builder.AddProject<Projects.Toka_Api>("api")
    .WithReference(database)
    .WithReference(mail)
    .WaitForCompletion(migrations)
    .WithHttpHealthCheck("/health");

builder.Build().Run();
