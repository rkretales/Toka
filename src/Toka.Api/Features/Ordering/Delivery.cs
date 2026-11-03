namespace Toka.Api.Features.Ordering;

/// <summary>A Delivery Zone: a distance band with its own Minimum Order and Delivery Fee (R33).</summary>
public sealed record DeliveryZone(double FromKm, double ToKm, decimal MinimumOrder, decimal Fee);

/// <summary>
/// Delivery Zones as distance bands from the restaurant rather than postcode ranges, so the rule
/// works in any country (ADR 0005).
/// </summary>
public sealed record DeliveryZones(IReadOnlyList<DeliveryZone> Bands, decimal FreeDeliveryFrom)
{
    public static readonly DeliveryZones Demo = new(
        [
            new DeliveryZone(0, 3, 35m, 4.50m),
            new DeliveryZone(3, 6, 50m, 6.50m),
            new DeliveryZone(6, 9, 70m, 8.50m),
        ],
        FreeDeliveryFrom: 80m);

    /// <summary>The band an address falls in; null when it is too far to deliver.</summary>
    public DeliveryZone? For(double distanceKm) => Bands.FirstOrDefault(b => distanceKm >= b.FromKm && distanceKm < b.ToKm);

    public decimal FeeFor(DeliveryZone zone, decimal basketGross) => basketGross >= FreeDeliveryFrom ? 0m : zone.Fee;
}

/// <summary>The <c>Delivery</c> configuration section: distance bands and the free-delivery threshold.</summary>
public sealed class DeliveryOptions
{
    public List<DeliveryZone> Bands { get; set; } = [];

    public decimal FreeDeliveryFrom { get; set; }

    public DeliveryZones ToZones() => Bands.Count == 0 ? DeliveryZones.Demo : new DeliveryZones([.. Bands.OrderBy(b => b.FromKm)], FreeDeliveryFrom);
}

public readonly record struct GeoPoint(double Latitude, double Longitude);

public static class Geo
{
    private const double EarthRadiusKm = 6371.0;

    /// <summary>Great-circle distance (haversine). As the crow flies is fair enough for a delivery band.</summary>
    public static double DistanceKm(GeoPoint from, GeoPoint to)
    {
        static double Radians(double degrees) => degrees * Math.PI / 180.0;
        var dLat = Radians(to.Latitude - from.Latitude);
        var dLon = Radians(to.Longitude - from.Longitude);
        var a = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2)) +
                (Math.Cos(Radians(from.Latitude)) * Math.Cos(Radians(to.Latitude)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2));
        return EarthRadiusKm * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }
}

/// <summary>The geocoding seam (ADR 0005). The demo adapter reads a seeded table of the fictional city's postcodes.</summary>
public interface IGeocoder
{
    Task<GeoPoint?> LocateAsync(string postcode, CancellationToken ct);
}
