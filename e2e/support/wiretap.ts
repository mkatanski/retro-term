import { createConnection, createServer, type Server, type Socket } from 'node:net'
import { join } from 'node:path'
import { readDoor } from './api'
import type { Terminal } from './terminal'

/** What a program has asked the monitor for, and what the app has said to it. */
export interface TappedCall {
  readonly method: string
  readonly params: Readonly<Record<string, unknown>>
  /** Undefined until it has come. */
  reply?: { readonly result?: unknown; readonly error?: { readonly message: string } }
}

/** Between a program and the app: hands everything on and writes the calls down, with an answer also for those that want none. */
export interface Wiretap {
  /** For RETRO_TERM_SOCKET of the program. */
  readonly socket: string
  readonly calls: readonly TappedCall[]
  /** The parameters of all calls of this name. */
  params(method: string): readonly Readonly<Record<string, unknown>>[]
  close(): void
}

interface Line {
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
}

function onLines(socket: Socket, listener: (line: string) => void): void {
  let rest = ''
  socket.setEncoding('utf8')
  socket.on('data', (piece: string) => {
    const lines = (rest + piece).split('\n')
    rest = lines.pop() ?? ''
    lines.forEach(listener)
  })
}

export async function tapWire(term: Terminal): Promise<Wiretap> {
  const door = await readDoor(term)
  const socket = join(term.dirs.root, 'tap')
  const calls: TappedCall[] = []
  const server: Server = createServer({ allowHalfOpen: true }, (program) => {
    const app = createConnection({ path: door.socket, allowHalfOpen: true })
    onLines(program, (text) => {
      const line = JSON.parse(text) as Line
      const call: TappedCall = { method: line.method ?? '', params: line.params ?? {} }
      calls.push(call)
      app.write(`${JSON.stringify({ ...line, id: `${calls.length - 1} ${line.id ?? 'tap'}` })}\n`)
    })
    onLines(app, (text) => {
      const line = JSON.parse(text) as Line & TappedCall['reply']
      if (typeof line.id !== 'string') {
        program.write(`${text}\n`)
        return
      }
      const [index = '', id = ''] = line.id.split(' ')
      const call = calls[Number(index)]
      if (call !== undefined) call.reply = line
      if (id !== 'tap') program.write(`${JSON.stringify({ ...line, id: Number(id) })}\n`)
    })
    for (const [one, other] of [[program, app], [app, program]] as const) {
      one.on('end', () => other.end())
      one.on('error', () => other.destroy())
    }
  })
  await new Promise<void>((listening) => { server.listen(socket, listening) })
  return {
    socket,
    calls,
    params: (method) => calls.filter((call) => call.method === method).map((call) => call.params),
    close: () => { server.close() },
  }
}
