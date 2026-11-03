import { setupServer } from 'msw/node'

/** API mock at the network seam. Tests add handlers with server.use(...). */
export const server = setupServer()
