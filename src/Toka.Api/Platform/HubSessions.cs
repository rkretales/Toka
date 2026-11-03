using System.Collections.Concurrent;
using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;

namespace Toka.Api.Platform;

/// <summary>
/// The live connections of each signed-in staff member, so that disabling an account or changing
/// its Role closes them at once: a security-stamp check only runs on HTTP requests, and an open
/// SignalR connection would otherwise keep receiving the floor and the kitchen.
/// </summary>
public sealed class HubSessions
{
    private readonly ConcurrentDictionary<string, ConcurrentDictionary<string, HubCallerContext>> _byUser = new();

    public void Add(Guid userId, HubCallerContext connection) =>
        _byUser.GetOrAdd(userId.ToString(), _ => new())[connection.ConnectionId] = connection;

    public void Remove(Guid userId, string connectionId)
    {
        if (_byUser.TryGetValue(userId.ToString(), out var connections))
        {
            connections.TryRemove(connectionId, out _);
        }
    }

    /// <summary>Closes every live connection of a User.</summary>
    public int EndFor(Guid userId)
    {
        if (!_byUser.TryRemove(userId.ToString(), out var connections))
        {
            return 0;
        }

        foreach (var connection in connections.Values)
        {
            connection.Abort();
        }

        return connections.Count;
    }
}

/// <summary>Registers each signed-in staff connection with <see cref="HubSessions"/>; anonymous guests are not tracked.</summary>
public sealed class HubSessionFilter(HubSessions sessions) : IHubFilter
{
    public async Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        if (UserId(context.Context.User) is { } id)
        {
            sessions.Add(id, context.Context);
        }

        await next(context);
    }

    public async Task OnDisconnectedAsync(HubLifetimeContext context, Exception? exception, Func<HubLifetimeContext, Exception?, Task> next)
    {
        if (UserId(context.Context.User) is { } id)
        {
            sessions.Remove(id, context.Context.ConnectionId);
        }

        await next(context, exception);
    }

    private static Guid? UserId(ClaimsPrincipal? user) =>
        Guid.TryParse(user?.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
