using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Ordering;

/// <summary>A postcode of the fictional city and where it lies.</summary>
public sealed class Postcode
{
    public required string Code { get; init; }

    public double Latitude { get; init; }

    public double Longitude { get; init; }
}

/// <summary>The demo geocoder: no external service, just the seeded postcode table (ADR 0005).</summary>
public sealed class DemoGeocoder(TokaDbContext db) : IGeocoder
{
    public async Task<GeoPoint?> LocateAsync(string postcode, CancellationToken ct)
    {
        var found = await db.Postcodes.AsNoTracking().SingleOrDefaultAsync(p => p.Code == postcode, ct);
        return found is null ? null : new GeoPoint(found.Latitude, found.Longitude);
    }
}

internal sealed class PostcodeConfiguration : IEntityTypeConfiguration<Postcode>
{
    /// <summary>Where the demo restaurant stands; the postcodes sit due north of it at known distances.</summary>
    public static readonly GeoPoint Restaurant = new(52.000, 5.000);

    public void Configure(EntityTypeBuilder<Postcode> builder)
    {
        builder.ToTable("postcodes");
        builder.HasKey(p => p.Code);
        builder.Property(p => p.Code).HasMaxLength(12);

        // 1001 lies 0.5 km away, 1002 1.5 km, … 1009 8.5 km; 1010 is 10.5 km, beyond delivery.
        const double KmPerDegreeLatitude = 111.195;
        double[] distances = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 10.5];
        builder.HasData(distances.Select((km, i) => new Postcode
        {
            Code = (1001 + i).ToString(System.Globalization.CultureInfo.InvariantCulture),
            Latitude = Math.Round(Restaurant.Latitude + (km / KmPerDegreeLatitude), 6),
            Longitude = Restaurant.Longitude,
        }));
    }
}
