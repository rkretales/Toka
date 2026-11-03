using Microsoft.EntityFrameworkCore;

namespace Toka.Api.Platform.Data;

public sealed class TokaDbContext(DbContextOptions<TokaDbContext> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(TokaDbContext).Assembly);
    }
}
