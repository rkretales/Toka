using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Settings;

/// <summary>
/// The restaurant settings row, held in memory: nearly every request reads its time zone or
/// currency, and only the Settings screen writes it, which clears it. A read that started before
/// a clear never stores its older row, and a copy lives a minute at most, so another instance's
/// save shows up soon too. Treat what it returns as read-only; it is shared between requests.
/// </summary>
public sealed class RestaurantSettingsCache(TimeProvider time)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(1);

    private Entry? _entry;
    private long _generation;

    public async Task<RestaurantSettings> GetAsync(TokaDbContext db, CancellationToken ct)
    {
        var entry = Volatile.Read(ref _entry);
        if (entry is not null && time.GetUtcNow() < entry.Expires)
        {
            return entry.Settings;
        }

        var generation = Interlocked.Read(ref _generation);
        var settings = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
        var fresh = new Entry(settings, time.GetUtcNow() + Lifetime);
        // Only store it if nothing cleared the cache while it was being read.
        if (Interlocked.Read(ref _generation) == generation)
        {
            Interlocked.CompareExchange(ref _entry, fresh, entry);
        }

        return settings;
    }

    public void Clear()
    {
        Interlocked.Increment(ref _generation);
        Volatile.Write(ref _entry, null);
    }

    private sealed record Entry(RestaurantSettings Settings, DateTimeOffset Expires);
}

/// <summary>Reads the restaurant settings for code that only needs a value or two.</summary>
public sealed class RestaurantSettingsReader(TokaDbContext db, RestaurantSettingsCache cache)
{
    public Task<RestaurantSettings> GetAsync(CancellationToken ct) => cache.GetAsync(db, ct);

    public async Task<string> CurrencyAsync(CancellationToken ct) => (await GetAsync(ct)).Currency;
}
