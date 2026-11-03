using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Platform.Data;

namespace Toka.Api.Features.Ordering;

/// <summary>The Kitchen Screen's live feed (Kitchen and Manager).</summary>
public sealed class KitchenHub : Hub
{
    public const string Path = "/hubs/kitchen";
}

/// <summary>
/// Order tracking for guests. A guest joins the group for their own Order by presenting its tracking
/// token; they hear about that Order only.
/// </summary>
public sealed class OrderTrackingHub : Hub
{
    public const string Path = "/hubs/orders";

    public Task Track(string token) => Groups.AddToGroupAsync(Context.ConnectionId, GroupFor(ManageTokens.Hash(token)));

    public static string GroupFor(string trackingTokenHash) => $"order:{trackingTokenHash}";
}

public interface IKitchenNotifier
{
    Task OrderChangedAsync(Guid orderId, CancellationToken ct);
}

/// <summary>Tells the Kitchen Screen and the guest's tracking page that an Order moved. Best effort: the change is saved.</summary>
public sealed partial class KitchenNotifier(
    IHubContext<KitchenHub> kitchen,
    IHubContext<OrderTrackingHub> tracking,
    TokaDbContext db,
    ILogger<KitchenNotifier> logger) : IKitchenNotifier
{
    public async Task OrderChangedAsync(Guid orderId, CancellationToken ct)
    {
        try
        {
            var order = await db.Orders.AsNoTracking().SingleAsync(o => o.Id == orderId, ct);
            await kitchen.Clients.All.SendAsync("OrderChanged", orderId, order.Status, ct);
            await tracking.Clients.Group(OrderTrackingHub.GroupFor(order.TrackingTokenHash)).SendAsync("OrderStatus", order.Status, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            LogFailed(logger, orderId, ex);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not broadcast a change to order {OrderId}")]
    private static partial void LogFailed(ILogger logger, Guid orderId, Exception exception);
}
