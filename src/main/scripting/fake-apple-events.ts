import type { AppleReply, AppleValue, ProcessOrigin } from '../native/native-addon'
import type { AppleEventHandler, AppleEvents } from './apple-events'

/** This app, started by the Finder. */
export const OURS: ProcessOrigin = { responsible: process.pid, group: 1_000, parents: [process.pid, 1], program: '/Applications/Retro-Term.app/Contents/MacOS/Retro-Term' }
/** Process ids that macOS never gives. */
export const SENDERS = {
  /** A program of another app. */
  outside: { responsible: 4_000_000, group: 4_000, parents: [4_000_001, 4_000_000, 1], program: '/Applications/Other.app/Contents/MacOS/Other' },
  /** A program in one of the channels. */
  inside: { ...OURS, parents: [3_000_001, 3_000_000, ...OURS.parents] },
  /** The same, after it has got rid of its parents and of whoever is responsible for it. */
  runaway: { responsible: 3_000_002, group: OURS.group, parents: [3_000_002, 1], program: '/usr/bin/osascript' },
  /** The same, but started by launchd on its behalf. */
  submitted: { responsible: 3_000_003, group: 3_000, parents: [3_000_003, 1], program: '/usr/bin/osascript' },
} as const
export type FakeSender = keyof typeof SENDERS

/** Lets a test send events, without macOS and its questions. Those of macOS, if there are any, are answered as well. */
export class FakeAppleEvents implements AppleEvents {
  readonly isThere = true
  readonly #real: AppleEvents
  #handler: AppleEventHandler | null = null
  #lastTicket = 0

  constructor(real: AppleEvents) {
    this.#real = real
  }

  serve(handler: AppleEventHandler): void {
    this.#handler = handler
    this.#real.serve(handler)
  }

  send(kind: string, parameters: Readonly<Record<string, AppleValue>>, sender: FakeSender = 'outside'): Promise<AppleReply> {
    if (this.#handler === null) return Promise.reject(new Error('Nobody answers yet'))
    this.#lastTicket += 1
    return this.#handler({ ticket: this.#lastTicket, kind, parameters, senders: [SENDERS[sender], SENDERS[sender]], ours: OURS })
  }
}
