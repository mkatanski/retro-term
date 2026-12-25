import type { Socket } from 'node:net'
import type { ApiWire } from './api-connection'

/** How long a client that is let go may take to read what was sent to it. */
const FAREWELL_MS = 2_000

/** The wire to a client on a real socket. */
export function createSocketWire(socket: Socket): ApiWire {
  return {
    send: (text) => {
      if (socket.writable) socket.write(text)
    },
    get unread() {
      return socket.writableLength
    },
    listen: (on) => {
      if (on) socket.resume()
      else socket.pause()
    },
    finish: () => {
      const timer = setTimeout(() => { socket.destroy() }, FAREWELL_MS)
      socket.once('close', () => { clearTimeout(timer) })
      socket.destroySoon()
    },
    cut: () => {
      socket.destroy()
    },
  }
}
