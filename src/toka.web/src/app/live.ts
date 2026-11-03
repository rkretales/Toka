import { HubConnectionBuilder, LogLevel, type HubConnection } from '@microsoft/signalr'

const connections = new Map<string, Promise<HubConnection>>()

function connect(path: string) {
  let connection = connections.get(path)
  if (!connection) {
    const hub = new HubConnectionBuilder().withUrl(path).withAutomaticReconnect().configureLogging(LogLevel.Warning).build()
    connection = hub.start().then(() => hub)
    connections.set(path, connection)
  }
  return connection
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
