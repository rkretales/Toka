import type { HubConnection } from '@microsoft/signalr'

const connections = new Map<string, Promise<HubConnection>>()

/** Whether a hub is delivering updates: said on screens that are read live, so a stale board is never taken for a current one. */
export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'offline'
const statuses = new Map<string, LiveStatus>()
const watchers = new Map<string, Set<(status: LiveStatus) => void>>()
function report(path: string, status: LiveStatus) {
  statuses.set(path, status)
  watchers.get(path)?.forEach((watcher) => watcher(status))
}

/** SignalR loads with the first live screen, not with every page. */
function connect(path: string) {
  let connection = connections.get(path)
  if (!connection) {
    connection = import('@microsoft/signalr').then(({ HubConnectionBuilder, LogLevel }) => {
      const hub = new HubConnectionBuilder().withUrl(path).withAutomaticReconnect().configureLogging(LogLevel.Warning).build()
      hub.onreconnecting(() => report(path, 'reconnecting'))
      hub.onreconnected(() => report(path, 'live'))
      hub.onclose(() => report(path, 'offline'))
      return hub.start().then(() => {
        report(path, 'live')
        return hub
      })
    })
    // A failed start is not cached, so the next subscriber tries again.
    connection.catch(() => {
      connections.delete(path)
      report(path, 'offline')
    })
    connections.set(path, connection)
  }
  return connection
}

/** Follows one Order on the tracking hub: the token proves it is the guest's own order. */
export function subscribeOrder(token: string, handler: (status: string) => void): () => void {
  const listener = (status: unknown) => handler(String(status))
  let active = true
  // A reconnect gets a new connection id outside the group, so the order is tracked again.
  const rejoin = (hub: HubConnection) => () => {
    if (active) hub.invoke('Track', token).catch((error: unknown) => console.warn('Live order updates unavailable', error))
  }
  const ready = connect('/hubs/orders')
  ready
    .then(async (hub) => {
      hub.on('OrderStatus', listener)
      hub.onreconnected(rejoin(hub))
      await hub.invoke('Track', token)
    })
    .catch((error: unknown) => console.warn('Live order updates unavailable', error))
  return () => {
    active = false
    void ready.then((hub) => hub.off('OrderStatus', listener)).catch(() => undefined)
  }
}

/**
 * Listens for a server event on a SignalR hub; returns an unsubscribe function. Live updates are a
 * nicety on top of normal fetching, so a failed connection is logged and otherwise ignored.
 */
export function subscribe<TArgs extends unknown[]>(path: string, event: string, handler: (...args: TArgs) => void): () => void {
  const listener = (...args: unknown[]) => handler(...(args as TArgs))
  const ready = connect(path)
  ready.then((hub) => hub.on(event, listener)).catch((error: unknown) => console.warn(`Live updates unavailable for ${path}`, error))
  return () => {
    void ready.then((hub) => hub.off(event, listener)).catch(() => undefined)
  }
}

/** Follows a hub's connection: called at once with where it stands, then on every change; returns a stop function. */
export function watchConnection(path: string, onChange: (status: LiveStatus) => void): () => void {
  const watching = watchers.get(path) ?? new Set()
  watchers.set(path, watching)
  watching.add(onChange)
  onChange(statuses.get(path) ?? 'connecting')
  connect(path).catch(() => undefined)
  return () => {
    watching.delete(onChange)
  }
}
