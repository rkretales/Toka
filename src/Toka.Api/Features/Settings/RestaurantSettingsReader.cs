using Microsoft.EntityFrameworkCore;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Settings;

/// <summary>Reads the restaurant settings once per request for code that only needs a value or two.</summary>
public sealed class RestaurantSettingsReader(TokaDbContext db)
{
    private RestaurantSettings? _settings;

    public async Task<RestaurantSettings> GetAsync(CancellationToken ct) =>
        _settings ??= await db.RestaurantSettings.AsNoTracking().SingleAsync(ct);

    public async Task<string> CurrencyAsync(CancellationToken ct) => (await GetAsync(ct)).Currency;
}
