namespace Toka.Api.Features.Bookings;

/// <summary>Lets host screens know Bookings changed. Implemented by the Floor feature, which depends on Bookings, not the reverse.</summary>
public interface IFloorNotifier
{
    Task BookingsChangedAsync(CancellationToken ct);
}
