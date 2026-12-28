import type { Opening, RemoteQuestion, RemoteVerdict, StreamHeard } from '@shared/api'
import type { FrontProgram } from '../servers'
import type { ApiConnection, ApiWire } from './api-connection'
import { StreamChannel, type StreamChannelOptions } from './stream-channel'

export interface StreamDeskOptions extends Pick<StreamChannelOptions, 'now' | 'after' | 'secret'> {
  /** ApiService.admit. */
  readonly admit: (session: string, wire: ApiWire, opening: Opening) => ApiConnection
  readonly write: (session: string, text: string) => void
  readonly waiting: (session: string) => number
  readonly canRead: (session: string) => Promise<boolean>
  readonly inFront: (session: string) => Promise<FrontProgram | null>
  readonly serverOf: (program: FrontProgram) => Promise<string | null>
  readonly onQuestion: (question: RemoteQuestion) => void
  readonly onWithdrawn: (question: number) => void
  /** The shells with a program that works the monitor through its terminal. */
  readonly onLights: (sessions: readonly string[]) => void
}

/** Programs that reach the monitor through their terminal, in all channels (docs/PRD-remote.md). */
export class StreamDesk {
  readonly #options: StreamDeskOptions
  readonly #channels = new Map<string, StreamChannel>()
  /** Whose question it is, by its number. */
  readonly #questions = new Map<number, StreamChannel>()
  readonly #lights = new Set<string>()
  #lastQuestion = 0
  #isOn = false

  constructor(options: StreamDeskOptions) {
    this.#options = options
  }

  /** Off: nobody is answered any more, and whoever works the monitor is let go. */
  turn(on: boolean): void {
    this.#isOn = on
    if (!on) for (const channel of this.#channels.values()) channel.switchOff()
  }

  /** Resolves when what stands behind it in the text may follow. */
  hear(session: string, heard: StreamHeard): Promise<void> {
    if (!this.#isOn) return Promise.resolve()
    const known = this.#channels.get(session)
    // Only hello brings a channel into being.
    if (known === undefined && heard.kind !== 'hello') return Promise.resolve()
    return (known ?? this.#add(session)).hear(heard)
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
  }

  #add(session: string): StreamChannel {
    const { admit, write, waiting, canRead, inFront, serverOf, onQuestion, onWithdrawn, onLights, now, after, secret } = this.#options
    const channel: StreamChannel = new StreamChannel({
      now, after, secret, serverOf,
      write: (text) => { write(session, text) },
      waiting: () => waiting(session),
      canRead: () => canRead(session),
      inFront: () => inFront(session),
      admit: (wire, opening) => admit(session, wire, opening),
      ask: (server) => {
        this.#lastQuestion += 1
        this.#questions.set(this.#lastQuestion, channel)
        onQuestion({ number: this.#lastQuestion, session, server })
        return this.#lastQuestion
      },
      withdraw: (question) => {
        this.#questions.delete(question)
        onWithdrawn(question)
      },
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
