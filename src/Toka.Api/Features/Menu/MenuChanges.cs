using Microsoft.AspNetCore.SignalR;

namespace Toka.Api.Features.Menu;

/// <summary>Live menu updates for open guest pages. Guests only listen; nothing is sent to the server.</summary>
public sealed class MenuHub : Hub
{
    public const string Path = "/hubs/menu";
}

/// <summary>
/// Tells open menus that something changed so they refetch. Best effort: the change is already
/// saved, so a broadcast failure is logged rather than failing the request.
/// </summary>
public sealed partial class MenuChanges(IHubContext<MenuHub> hub, ILogger<MenuChanges> logger)
{
    public Task PublishAsync(CancellationToken ct) => SendAsync("MenuChanged", [], ct);

    public Task PublishAvailabilityAsync(Guid dishId, bool soldOut, CancellationToken ct) =>
        SendAsync("DishAvailabilityChanged", [dishId, soldOut], ct);

    private async Task SendAsync(string method, object?[] args, CancellationToken ct)
    {
        try
        {
            await hub.Clients.All.SendCoreAsync(method, args, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            LogBroadcastFailed(logger, method, ex);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not broadcast {Method} to open menus")]
    private static partial void LogBroadcastFailed(ILogger logger, string method, Exception exception);
}
