import { API_LIMITS, STREAM_HEAD, STREAM_OSC } from '@shared/api'
import type { Terminal } from '@xterm/headless'

/** Characters of one sequence that are kept: a whole line of the protocol, and what stands before it. */
export const STREAM_LIMIT = API_LIMITS.lineBytes + STREAM_HEAD

/** Hears what programs say to the monitor through their terminal. A promise holds up the text behind it. */
export interface StreamListener {
  /** What stood behind the number, and how long that was. Of a sequence beyond the limit only the beginning is left. */
  said(data: string, length: number): void | Promise<void>
  /** A mark of a shell, here or on another machine, says that the program in front has ended. */
  ended(): void | Promise<void>
  /** The terminal starts over. */
  reset(): void
}

/** What is used here of the inside of @xterm/headless 6.0.0: its own handler for text keeps 10 MB of each sequence. */
interface OscHandler {
  start(): void
  put(data: Uint32Array, start: number, end: number): void
  end(success: boolean): boolean | Promise<boolean>
}
interface Internals {
  readonly _inputHandler: {
    readonly _parser: { registerOscHandler(number: number, handler: OscHandler): unknown }
    /** That of the terminal, but its types know nothing of the promise. */
    registerOscHandler(number: number, callback: (data: string) => boolean | Promise<boolean>): unknown
  }
}

/** So many letters go into one call. */
const MOST_ARGUMENTS = 4096

function textOf(codes: Uint32Array): string {
  // Of plain letters this one makes a text that takes half the memory.
  const make = codes.some((code) => code > 0xffff) ? String.fromCodePoint : String.fromCharCode
  let text = ''
  for (let from = 0; from < codes.length; from += MOST_ARGUMENTS) text += make(...codes.subarray(from, from + MOST_ARGUMENTS))
  return text
}

/** Collects one sequence after the other. */
class StreamHandler implements OscHandler {
  private readonly said: StreamListener['said']
  private data = ''
  private length = 0

  constructor(said: StreamListener['said']) {
    this.said = said
  }

  start(): void {
    this.data = ''
    this.length = 0
  }

  put(data: Uint32Array, start: number, end: number): void {
    const before = this.length
    this.length += end - start
    if (this.length <= STREAM_LIMIT) this.data += textOf(data.subarray(start, end))
    // Letter by letter: a part of a text would keep all of it in memory.
    else if (before <= STREAM_LIMIT) this.data = [...`${this.data}${textOf(data.subarray(start, Math.min(end, start + STREAM_HEAD)))}`.slice(0, STREAM_HEAD)].join('')
  }

  end(success: boolean): boolean | Promise<boolean> {
    const { data, length } = this
    this.start()
    // It was cut off by the start of another one, or cancelled.
    if (!success) return true
    const waits = this.said(data, length)
    return waits === undefined ? true : waits.then(() => true)
  }
}

export function followStream(terminal: Terminal, listener: StreamListener): void {
  const { _core: { _inputHandler: handler } } = terminal as Terminal & { readonly _core: Internals }
  handler._parser.registerOscHandler(STREAM_OSC, new StreamHandler((data, length) => listener.said(data, length)))
  // The others follow these marks, too, so nothing here takes them away.
  handler.registerOscHandler(133, (data) => {
    if (!/^[AD](?:;|$)/.test(data)) return false
    const waits = listener.ended()
    return waits === undefined ? false : waits.then(() => false)
  })
  terminal.parser.registerEscHandler({ final: 'c' }, () => {
    listener.reset()
    return false
  })
}
