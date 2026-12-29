import type { ScreenPart } from './marks'

/**
 * The conversation with programs that reach the monitor through their terminal (docs/PRD-remote.md, 4.1), both directions
 * of it. `sdk/retro-term.mjs` has the other side, written on its own; a test keeps the two in step.
 */

/** The number of the OSC sequences. Other terminals skip them. */
export const STREAM_OSC = 1979
/** `hi` has the version that both speak: never a higher one than the program has said. As long as there is only one it is that. */
export const STREAM_VERSION = 1

/** Why the monitor is not there, or not any more. */
export const END_REASONS = ['refused', 'gone', 'off'] as const
export type EndReason = (typeof END_REASONS)[number]

/** 32 hexadecimal digits: keys, seals, secrets, and what we give out with `hi`. */
const DIGITS = '[0-9a-f]{32}'
export const isStreamSecret = (value: unknown): value is string => typeof value === 'string' && new RegExp(`^${DIGITS}$`).test(value)

/**
 * What a program says. `text` is JSON that nobody has read yet.
 *
 * A program makes a `key` by chance and shows only its `seal` at first. The secret of a conversation comes from the key and
 * from what we have given out with `hi`. So an answer that has gone astray, as tmux may send it to another program, is worth
 * nothing to whoever gets it (REMOTE-43).
 */
export type StreamMessage =
  | { readonly kind: 'hello'; readonly version: number; readonly seal: string; readonly isTmux: boolean }
  | { readonly kind: 'open'; readonly secret: string; readonly key: string; readonly text: string }
  /** `number` counts the calls of a conversation from 1, so that one that got lost on the way is missed. */
  | { readonly kind: 'call'; readonly secret: string; readonly number: number; readonly text: string }
  /** `number`: of the last call. */
  | { readonly kind: 'here'; readonly secret: string; readonly number: number; readonly typed: Typed }
  | { readonly kind: 'bye'; readonly secret: string }

/** What has reached a program since it said `open`: the totals, so that a word that gets lost costs nothing. In tmux not all that is typed does. */
export interface Typed {
  /** Letters, Enter, Tab, Backspace and plain arrows. */
  readonly keys: number
  /** What might have been an order to tmux and has reached the program all the same, and whatever came right behind it. */
  readonly orders: number
  /** Of the last line that it has got from us; null before the first. Only who has really got it can know. */
  readonly receipt: string | null
}

/** What the page tells main of a channel, in the order in which it stands in the text. */
export type StreamHeard =
  | StreamMessage
  /** A call beyond `lineBytes`. What was in it is gone. */
  | { readonly kind: 'long'; readonly secret: string }
  /** Calls beyond the budget, by their ids; those that want no answer are not listed. */
  | { readonly kind: 'dropped'; readonly secret: string; readonly ids: readonly (string | number | null)[] }
  /** At least one call before this place never got here: tmux drops what comes while it draws anew. */
  | { readonly kind: 'gap'; readonly secret: string }
  /** A mark of a shell says that the program in front has ended. */
  | { readonly kind: 'ended' }
  /** The terminal starts over (RIS). */
  | { readonly kind: 'reset' }

/** What stands before the JSON at most: a word, a secret and a key. */
export const STREAM_HEAD = 'open;'.length + 2 * (32 + 1)

/** Words behind the seal that this version does not know are for a later one, and passed over: at that moment nobody knows yet which one both speak. */
const HELLO = new RegExp(`^hello;([1-9]\\d{0,5});(${DIGITS})((?:;[a-z0-9.=-]{1,32}){0,8})$`)
const OPEN = new RegExp(`^open;(${DIGITS});(${DIGITS});`)
const CALL = new RegExp(`^call;(${DIGITS});([1-9]\\d{0,14});`)
const HERE = new RegExp(`^here;(${DIGITS});(0|[1-9]\\d{0,14});(\\d{1,9});(\\d{1,9});(0|[0-9a-f]{8})$`)
const BYE = new RegExp(`^bye;(${DIGITS})$`)

/** Reads what stands behind `1979;`. Null for whatever else somebody may write there. */
export function parseStreamMessage(data: string): StreamMessage | null {
  const [, version, seal = '', words = ''] = HELLO.exec(data) ?? []
  if (version !== undefined) return { kind: 'hello', version: Number(version), seal, isTmux: words.split(';').includes('tmux') }
  const [opening, toOpen = '', key = ''] = OPEN.exec(data) ?? []
  if (opening !== undefined) return { kind: 'open', secret: toOpen, key, text: data.slice(opening.length) }
  const [calling, toCall = '', number] = CALL.exec(data) ?? []
  if (calling !== undefined) return { kind: 'call', secret: toCall, number: Number(number), text: data.slice(calling.length) }
  const [being, here = '', last, keys, orders, receipt = '0'] = HERE.exec(data) ?? []
  if (being !== undefined) return { kind: 'here', secret: here, number: Number(last), typed: { keys: Number(keys), orders: Number(orders), receipt: receipt === '0' ? null : receipt } }
  const [, bye] = BYE.exec(data) ?? []
  return bye === undefined ? null : { kind: 'bye', secret: bye }
}

/** The beginning of a seal. All that we say has it in front, so that nobody takes what was meant for another program. */
export const tagOf = (seal: string): string => seal.slice(0, 8)

/**
 * What we send may end up at the prompt of a shell, and Enter may be pressed there (REMOTE-04): no quotes, no `$`, no
 * second `;`, and no line feed.
 */
const sequence = (text: string): string => `\x1b]${STREAM_OSC};${text}\x1b\\`

/** `given`: 32 hexadecimal digits by chance, new each time. */
export const encodeHi = (tag: string, given: string): string => sequence(`hi:${STREAM_VERSION}:${tag}:${given}`)
export const encodeEnd = (tag: string, reason: EndReason): string => sequence(`end:${tag}:${reason}`)

export const isReceipt = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}$/.test(value)

/** One line of the protocol, with or without its line feed. `receipt`: 8 hexadecimal digits by chance, which a program in tmux gives back. */
export function encodeSay(tag: string, receipt: string, line: string): string {
  const bytes = new TextEncoder().encode(line.trimEnd())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return sequence(`say:${tag}:${receipt}:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`)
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

/**
 * Where a program is that has only a part of the screen, by its marks: `active` while the cursor stands in it, so that it
 * gets what is typed; `seen` while something else does; `gone` while its marks are not to be seen, or not where they belong.
 */
export const PART_STATES = ['active', 'seen', 'gone'] as const
export type PartState = (typeof PART_STATES)[number]

/** Main wants to know of these parts of a channel. Those that are not listed any more are of no interest. */
export interface PartWatch {
  /** PtySession.id of the shell of the channel. */
  readonly session: string
  readonly parts: readonly ScreenPart[]
}
