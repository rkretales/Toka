using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Toka.Api.Platform.Data;

/// <summary>Lets <c>dotnet ef migrations add</c> build the model without starting the app or a database.</summary>
internal sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<TokaDbContext>
{
    public TokaDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<TokaDbContext>()
            .UseNpgsql("Host=localhost;Database=toka_design")
            .UseSnakeCaseNamingConvention()
            .Options);
}
