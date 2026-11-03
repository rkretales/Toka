using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Settings;

/// <summary>
/// The restaurant's local time. Services, Sold Out and reporting days follow the wall clock in the
/// restaurant's time zone, not UTC (ADR 0005).
/// </summary>
public sealed class RestaurantClock(TimeProvider time, TokaDbContext db)
{
    private TimeZoneInfo? _zone;

    public async Task<TimeZoneInfo> TimeZoneAsync(CancellationToken ct)
    {
        if (_zone is null)
        {
            var id = await db.RestaurantSettings.Select(s => s.TimeZone).SingleAsync(ct);
            _zone = TimeZoneInfo.FindSystemTimeZoneById(id);
        }

        return _zone;
    }

    public async Task<DateTime> LocalNowAsync(CancellationToken ct) =>
        TimeZoneInfo.ConvertTime(time.GetUtcNow(), await TimeZoneAsync(ct)).DateTime;

    public async Task<DateOnly> TodayAsync(CancellationToken ct) => DateOnly.FromDateTime(await LocalNowAsync(ct));

    /// <summary>An instant as the restaurant's wall-clock time.</summary>
    public async Task<DateTime> LocalAsync(DateTimeOffset instant, CancellationToken ct) =>
        TimeZoneInfo.ConvertTime(instant, await TimeZoneAsync(ct)).DateTime;
}
