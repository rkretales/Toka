using Toka.Api.Features.Ordering;

namespace Toka.UnitTests.Ordering;

public sealed class DeliveryTests
{
    [Theory]
    [InlineData(0.4, 35, 4.50)]
    [InlineData(2.99, 35, 4.50)]
    [InlineData(3.0, 50, 6.50)]
    [InlineData(8.9, 70, 8.50)]
    public void Each_distance_band_has_its_own_minimum_order_and_fee(double km, decimal minimum, decimal fee)
    {
        var zone = DeliveryZones.Demo.For(km);

        zone.ShouldNotBeNull();
        zone.MinimumOrder.ShouldBe(minimum);
        zone.Fee.ShouldBe(fee);
    }

    [Fact]
    public void Nothing_is_delivered_beyond_the_last_band()
    {
        DeliveryZones.Demo.For(9.0).ShouldBeNull();
    }

    [Theory]
    [InlineData(79.99, 4.50)]
    [InlineData(80.00, 0)]
    public void Delivery_is_free_from_eighty_euros(decimal basket, decimal expectedFee)
    {
        DeliveryZones.Demo.FeeFor(DeliveryZones.Demo.For(1)!, basket).ShouldBe(expectedFee);
    }

    [Fact]
    public void Distance_is_measured_along_the_earth_between_two_points()
    {
        // Two points 0.01° of latitude apart are about 1.11 km apart.
        Geo.DistanceKm(new GeoPoint(52.0, 5.0), new GeoPoint(52.01, 5.0)).ShouldBe(1.11, tolerance: 0.01);
    }
}
