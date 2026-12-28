import type { Opening, PartState, PartWatch, RemoteHolder, RemoteQuestion, RemoteVerdict, StreamHeard } from '@shared/api'
import { isSameProgram, type FrontProgram, type Server } from '../servers'
import type { ApiConnection, ApiWire } from './api-connection'
import { HandWatch } from './hand-watch'
import { StreamChannel, type FrontServer, type StreamChannelOptions } from './stream-channel'

export interface StreamDeskOptions extends Pick<StreamChannelOptions, 'now' | 'after' | 'secret' | 'trust'> {
  /** ApiService.admit. */
  readonly admit: (session: string, wire: ApiWire, opening: Opening) => ApiConnection
  readonly write: (session: string, text: string) => void
  readonly waiting: (session: string) => number
  readonly canRead: (session: string) => Promise<boolean>
  readonly inFront: (session: string) => Promise<FrontProgram | null>
  /** Whether there is such a shell. */
  readonly isThere: (session: string) => boolean
  readonly serverOf: (program: FrontProgram) => Promise<FrontServer | null>
  readonly onQuestion: (question: RemoteQuestion) => void
  readonly onWithdrawn: (question: number) => void
  /** A program has the monitor without a question, since its server is trusted (REMOTE-24). */
  readonly onBegun: (holder: RemoteHolder) => void
  /** The shells with a program that works the monitor through its terminal. */
  readonly onLights: (sessions: readonly string[]) => void
  /** The parts of a channel whose place matters (REMOTE-43). */
  readonly onWatch: (watch: PartWatch) => void
}

/** Programs that reach the monitor through their terminal, in all channels (docs/PRD-remote.md). */
export class StreamDesk {
  readonly #options: StreamDeskOptions
  readonly #channels = new Map<string, StreamChannel>()
  /** By their channel, from the first key on: the one that has started a game was typed before that could say anything. */
  readonly #hands = new Map<string, HandWatch>()
  /** Whose question it is, by its number. */
  readonly #questions = new Map<number, StreamChannel>()
  readonly #lights = new Set<string>()
  #lastQuestion = 0
  /** The last program that had the monitor without a question, by its channel, with the number that the page knows it by. */
  readonly #begun = new Map<string, { readonly program: FrontProgram; readonly number: number }>()
  #lastBegun = 0
  #isOn = false
  #isOnlyTrusted = false

  constructor(options: StreamDeskOptions) {
    this.#options = options
  }

  /**
   * Off: nobody is answered any more, and whoever works the monitor is let go. With `onlyTrusted` the user is asked about
   * nobody, and only servers on the list get it (REMOTE-13).
   */
  turn(on: boolean, onlyTrusted = false): void {
    this.#isOn = on
    this.#isOnlyTrusted = onlyTrusted
    for (const channel of this.#channels.values()) {
      if (on) channel.trustChanged()
      else channel.switchOff()
    }
  }

  /** The list of trusted servers is another one; `gone` are those that were taken off it (REMOTE-25). */
  trustChanged(gone: readonly Server[]): void {
    for (const channel of this.#channels.values()) channel.trustChanged(gone)
  }

  /** Resolves when what stands behind it in the text may follow. */
  hear(session: string, heard: StreamHeard): Promise<void> {
    if (!this.#isOn) return Promise.resolve()
    const known = this.#channels.get(session)
    // Only hello brings a channel into being.
    if (known === undefined && heard.kind !== 'hello') return Promise.resolve()
    return (known ?? this.#add(session)).hear(heard)
  }

  /** The user has typed this into the terminal of a channel, or the terminal has answered it to somebody. Only the time is kept. */
  typed(session: string, data: string): void {
    if (!this.#options.isThere(session)) return
    const units = this.#handOf(session).typed(data)
    this.#channels.get(session)?.typed(units)
  }

  /** The page has looked for a part of a channel. */
  found(session: string, marks: string, state: PartState): void {
    this.#channels.get(session)?.found(marks, state)
  }

  answer(question: number, verdict: RemoteVerdict): void {
    const channel = this.#questions.get(question)
    this.#questions.delete(question)
    channel?.answer(question, verdict)
  }

  takeBack(session: string): void {
    this.#channels.get(session)?.takeBack()
  }

  /** The channel of this shell is closed but may come back, or has. */
  rest(session: string, on: boolean): void {
    this.#channels.get(session)?.rest(on)
  }

  endSession(session: string): void {
    this.#channels.get(session)?.dispose()
    this.#channels.delete(session)
    this.#begun.delete(session)
    this.#hands.delete(session)
  }

  #handOf(session: string): HandWatch {
    const hand = this.#hands.get(session) ?? new HandWatch(this.#options.now)
    this.#hands.set(session, hand)
    return hand
  }

  #numberOf(session: string, program: FrontProgram): number {
    const last = this.#begun.get(session)
    if (last !== undefined && isSameProgram(last.program, program)) return last.number
    this.#lastBegun += 1
    this.#begun.set(session, { program, number: this.#lastBegun })
    return this.#lastBegun
  }

  #add(session: string): StreamChannel {
    const { admit, write, waiting, canRead, inFront, serverOf, trust, onQuestion, onWithdrawn, onBegun, onLights, onWatch, now, after, secret } = this.#options
    const channel: StreamChannel = new StreamChannel({
      now, after, secret, serverOf, trust,
      hand: this.#handOf(session),
      isOnlyTrusted: () => this.#isOnlyTrusted,
      write: (text) => { write(session, text) },
      waiting: () => waiting(session),
      canRead: () => canRead(session),
      inFront: () => inFront(session),
      admit: (wire, opening) => admit(session, wire, opening),
      ask: (server, mayTrust) => {
        this.#lastQuestion += 1
        this.#questions.set(this.#lastQuestion, channel)
        onQuestion({ number: this.#lastQuestion, session, server, mayTrust })
        return this.#lastQuestion
      },
      withdraw: (question) => {
        this.#questions.delete(question)
        onWithdrawn(question)
      },
      onBegun: (server, program) => { onBegun({ session, server, program: this.#numberOf(session, program) }) },
      onWatch: (parts) => { onWatch({ session, parts }) },
      onLight: (on) => {
        if (on) this.#lights.add(session)
        else this.#lights.delete(session)
        onLights([...this.#lights])
      },
    })
    this.#channels.set(session, channel)
    return channel
  }
}
