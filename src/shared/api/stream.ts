/**
 * The conversation with programs that reach the monitor through their terminal (docs/PRD-remote.md, 4.1), both directions
 * of it. `sdk/retro-term.mjs` has the other side, written on its own; a test keeps the two in step.
 */

/** The number of the OSC sequences. Other terminals skip them. */
export const STREAM_OSC = 1979
export const STREAM_VERSION = 1

/** Why the monitor is not there, or not any more. */
export const END_REASONS = ['refused', 'gone', 'off'] as const
export type EndReason = (typeof END_REASONS)[number]

/** 32 hexadecimal digits. */
const SECRET = '[0-9a-f]{32}'
export const isStreamSecret = (value: unknown): value is string => typeof value === 'string' && new RegExp(`^${SECRET}$`).test(value)

/** What a program says. `text` is JSON that nobody has read yet. */
export type StreamMessage =
  | { readonly kind: 'hello'; readonly version: number }
  | { readonly kind: 'open' | 'call'; readonly secret: string; readonly text: string }
  | { readonly kind: 'here' | 'bye'; readonly secret: string }

/** What the page tells main of a channel, in the order in which it stands in the text. */
export type StreamHeard =
  | StreamMessage
  /** A call beyond `lineBytes`. What was in it is gone. */
  | { readonly kind: 'long'; readonly secret: string }
  /** Calls beyond the budget, by their ids; those that want no answer are not listed. */
  | { readonly kind: 'dropped'; readonly secret: string; readonly ids: readonly (string | number | null)[] }
  /** A mark of a shell says that the program in front has ended. */
  | { readonly kind: 'ended' }
  /** The terminal starts over (RIS). */
  | { readonly kind: 'reset' }

/** What stands before the JSON at most: a word and a secret. */
export const STREAM_HEAD = 'open;'.length + 32 + 1

const HELLO = /^hello;([1-9]\d{0,5})$/
const WITH_TEXT = new RegExp(`^(open|call);(${SECRET});`)
const PLAIN = new RegExp(`^(here|bye);(${SECRET})$`)

/** Reads what stands behind `1979;`. Null for whatever else somebody may write there. */
export function parseStreamMessage(data: string): StreamMessage | null {
  const hello = HELLO.exec(data)
  if (hello !== null) return { kind: 'hello', version: Number(hello[1]) }
  const [head, word, secret = ''] = WITH_TEXT.exec(data) ?? PLAIN.exec(data) ?? []
  if (head === undefined) return null
  if (word === 'open' || word === 'call') return { kind: word, secret, text: data.slice(head.length) }
  return { kind: word === 'here' ? 'here' : 'bye', secret }
}

/**
 * What we send may end up at the prompt of a shell, and Enter may be pressed there (REMOTE-04): no quotes, no `$`, no
 * second `;`, and no line feed.
 */
const sequence = (text: string): string => `\x1b]${STREAM_OSC};${text}\x1b\\`

export const encodeHi = (secret: string): string => sequence(`hi:${STREAM_VERSION}:${secret}`)
export const encodeEnd = (reason: EndReason): string => sequence(`end:${reason}`)

/** One line of the protocol, with or without its line feed. */
export function encodeSay(line: string): string {
  const bytes = new TextEncoder().encode(line.trimEnd())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return sequence(`say:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`)
}

/** Somebody asks for the monitor, and the user has to say whether they get it. */
export interface RemoteQuestion {
  readonly number: number
  /** PtySession.id of the shell of its channel. */
  readonly session: string
  /** The server that the ssh in front goes to, as ssh says; null when it is no ssh, or there is any doubt. */
  readonly server: string | null
  /** Whether the user may answer ALWAYS: only where nobody can doubt which server it is (REMOTE-21). */
  readonly mayTrust: boolean
}
/** ALWAYS counts for the server, ONCE for the program in front. */
export const REMOTE_VERDICTS = ['once', 'always', 'no'] as const
export type RemoteVerdict = (typeof REMOTE_VERDICTS)[number]

/** A server that is not asked about, as the settings show it. */
export interface TrustedServer {
  /** Given out by main. It is another one after a restart. */
  readonly id: number
  /** user@address:port. No two have the same. */
  readonly name: string
  /** The day of the ALWAYS, e.g. 2026-12-28. */
  readonly since: string
}

/** A program on a trusted server has the monitor, and nobody was asked (REMOTE-24). */
export interface RemoteHolder {
  /** PtySession.id of the shell of its channel. */
  readonly session: string
  readonly server: string
  /** The same for each light of one ssh, and never of two. The page names each once. */
  readonly program: number
}
