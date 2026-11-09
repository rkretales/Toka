using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Settings;

/// <summary>
/// The restaurant settings row, held in memory: nearly every request reads its time zone or
/// currency, and only the Settings screen writes it, which clears it. Treat what it returns as
/// read-only; it is shared between requests.
/// </summary>
public sealed class RestaurantSettingsCache
{
    private RestaurantSettings? _settings;

    public async Task<RestaurantSettings> GetAsync(TokaDbContext db, CancellationToken ct)
    {
        var settings = Volatile.Read(ref _settings);
        if (settings is null)
        {
            settings = await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);
            Volatile.Write(ref _settings, settings);
        }

        return settings;
    }

    public void Clear() => Volatile.Write(ref _settings, null);
}

/// <summary>Reads the restaurant settings for code that only needs a value or two.</summary>
public sealed class RestaurantSettingsReader(TokaDbContext db, RestaurantSettingsCache cache)
{
    public Task<RestaurantSettings> GetAsync(CancellationToken ct) => cache.GetAsync(db, ct);

    public async Task<string> CurrencyAsync(CancellationToken ct) => (await GetAsync(ct)).Currency;
}
