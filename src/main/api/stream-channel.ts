import { API_LIMITS, encodeEnd, encodeHi, encodeSay, parseOpening, type EndReason, type Opening, type RemoteVerdict, type StreamHeard } from '@shared/api'
import { timingSafeEqual } from 'node:crypto'
import { isSameProgram, type FrontProgram } from '../servers'
import { TOO_FAST, type ApiConnection, type ApiWire } from './api-connection'
import { OPEN_ID } from './api-service'
import { encodeError, readMessage } from './json-rpc'
import { QUIET_SECONDS, StreamWire } from './stream-wire'

/** After this long without a word everything is given back (docs/PRD-remote.md, 4.4). */
export const GONE_SECONDS = 6
/** Between two looks at which program is in front. A mark of the shell is faster, but not every shell has them. */
export const LOOK_SECONDS = 0.5
/** Secrets that were given out and not used, or whose program may come back. */
const MOST_SECRETS = 8
/** A program that asks and withdraws again and again has had its answer after so many times. */
const MOST_ASKED = 3
/** A line that `ApiConnection` finds too long, whatever the program had in it. */
const TOO_LONG = Buffer.from(`${'x'.repeat(API_LIMITS.lineBytes + 1)}\n`)

export interface StreamChannelOptions {
  /** Types it into the terminal. */
  readonly write: (text: string) => void
  /** Writes that the terminal has not taken yet. */
  readonly waiting: () => number
  /** Whether a program there would read an answer (REMOTE-03). */
  readonly canRead: () => Promise<boolean>
  /** Null while a shell waits at its prompt. */
  readonly inFront: () => Promise<FrontProgram | null>
  /** The name of its server; null when it has none, or there is any doubt. */
  readonly serverOf: (program: FrontProgram) => Promise<string | null>
  readonly admit: (wire: ApiWire, opening: Opening) => ApiConnection
  /** Puts the question to the user and returns its number. */
  readonly ask: (server: string | null) => number
  /** Nobody is there any more who would hear the answer. */
  readonly withdraw: (question: number) => void
  readonly onLight: (on: boolean) => void
  /** Seconds. */
  readonly now: () => number
  /** Returns what calls it off. */
  readonly after: (seconds: number, run: () => void) => () => void
  readonly secret: () => string
}

/** What the user has said about one program in front. It holds for as long as that runs (REMOTE-14). */
interface Permission {
  readonly program: FrontProgram
  readonly verdict: 'allowed' | 'refused' | null
  readonly asked: number
}

/** Has said `open` and has no answer yet. */
interface Waiting {
  readonly secret: string
  heardAt: number
  program: FrontProgram | null
  opening: Opening | null
  question: number | null
}

/** Works the monitor. */
interface Light {
  readonly secret: string
  readonly program: FrontProgram
  readonly wire: StreamWire
  readonly connection: ApiConnection
}

const isSame = (one: string, other: string): boolean => one.length === other.length && timingSafeEqual(Buffer.from(one), Buffer.from(other))
const withSecret = (list: readonly string[], secret: string): readonly string[] => [...list, secret].slice(-MOST_SECRETS)
const without = (list: readonly string[], secret: string): readonly string[] => list.filter((one) => !isSame(one, secret))
const isIn = (list: readonly string[], secret: string): boolean => without(list, secret).length < list.length

function readOpening(text: string): ReturnType<typeof parseOpening> {
  try {
    return parseOpening(JSON.parse(text))
  } catch {
    return { problem: 'What stands behind the secret must be JSON' }
  }
}

/** The conversation with the programs of one channel that come through its terminal (docs/PRD-remote.md, 4). */
export class StreamChannel {
  readonly #options: StreamChannelOptions
  #issued: readonly string[] = []
  /** Their light was given back, and if they are still there they do not know (REMOTE-33). */
  #lost: readonly string[] = []
  #permission: Permission | null = null
  #waiting: Waiting | null = null
  #light: Light | null = null
  #isDeaf = false
  /** Grows with every switching off: nothing that was on its way before counts afterwards. */
  #era = 0
  #isTelling = false
  #isLooking = false
  #stopWatch: (() => void) | null = null

  constructor(options: StreamChannelOptions) {
    this.#options = options
  }

  /** Resolves when what stands behind it in the text may follow: for a call when it has been carried out (REMOTE-06). */
  async hear(heard: StreamHeard): Promise<void> {
    if (this.#isDeaf) return
    const { kind } = heard
    if (kind === 'hello') await this.#greet()
    else if (kind === 'ended' || kind === 'reset') this.#leave()
    // The answer of the user may take long, and the game goes on meanwhile.
    else if (kind === 'open') void this.#open(heard.secret, heard.text)
    else if (this.#light !== null && isSame(this.#light.secret, heard.secret)) await this.#obey(this.#light, heard)
    else if (this.#waiting !== null && isSame(this.#waiting.secret, heard.secret)) {
      if (kind === 'bye') this.#stopWaiting()
      else this.#waiting.heardAt = this.#options.now()
    } else if (kind === 'bye') this.#lost = without(this.#lost, heard.secret)
    else await this.#tellLost(heard.secret)
  }

  /** The user has answered. */
  answer(question: number, verdict: RemoteVerdict): void {
    const waiting = this.#waiting
    if (waiting?.question !== question || waiting.question === null || this.#permission === null) return
    const permission: Permission = { ...this.#permission, verdict: verdict === 'once' ? 'allowed' : 'refused' }
    this.#permission = permission
    // It is answered, so there is nothing to withdraw.
    waiting.question = null
    // Nobody may be there any more. Should somebody be, they ask again, and the answer is known by then.
    if (this.#silence >= QUIET_SECONDS) {
      this.#leave()
      return
    }
    void this.#isInFront(permission.program).then((isThere) => {
      if (this.#waiting !== waiting) return
      if (isThere) this.#decide(waiting, permission)
      else this.#leave()
    })
  }

  /** The user wants the monitor back, and is not asked by this program again (REMOTE-16). */
  takeBack(): void {
    if (this.#light === null) return
    const { secret, program } = this.#light
    const silence = this.#silence
    this.#endLight()
    if (this.#permission !== null) this.#permission = { ...this.#permission, verdict: 'refused' }
    this.#sayOff(secret, program, silence)
  }

  /** Programs are switched off: whoever is there hears of it, and nothing that was said before counts. */
  switchOff(): void {
    const held = this.#light ?? this.#waiting
    const silence = this.#silence
    this.#era += 1
    this.#stopWaiting()
    this.#endLight()
    this.#permission = null
    this.#issued = this.#lost = []
    if (held !== null) this.#sayOff(held.secret, held.program, silence)
  }

  /** Its channel is closed and may come back (CHAN-10). Its programs go on, but nobody hears them. */
  rest(on: boolean): void {
    if (on) this.#leave()
    this.#isDeaf = on
  }

  /** The shell has ended. */
  dispose(): void {
    this.rest(true)
  }

  /** Not at the prompt of a shell, and not where whole lines are read: there it would stay for whoever comes next (REMOTE-03). */
  async #greet(): Promise<void> {
    const { canRead, secret: make, write } = this.#options
    const era = this.#era
    if (!(await canRead()) || this.#isDeaf || era !== this.#era) return
    const secret = make()
    this.#issued = withSecret(this.#issued, secret)
    write(encodeHi(secret))
  }

  async #open(secret: string, text: string): Promise<void> {
    if (!isIn(this.#issued, secret)) {
      if (this.#light?.secret !== secret && this.#waiting?.secret !== secret) await this.#tellLost(secret)
      return
    }
    // Each opens once, and only now ends what was there before (REMOTE-02).
    this.#issued = without(this.#issued, secret)
    this.#stopWaiting()
    this.#endLight()
    const { now, inFront, write, serverOf, ask } = this.#options
    const waiting: Waiting = { secret, heardAt: now(), program: null, opening: null, question: null }
    this.#waiting = waiting
    this.#watch()
    const isOver = (): boolean => this.#waiting !== waiting
    try {
      const opening = readOpening(text)
      const program = await inFront()
      if (isOver()) return
      // Only a shell is there, which would get the answer.
      if (program === null) {
        this.#waiting = null
        return
      }
      if ('problem' in opening) {
        write(encodeSay(encodeError(OPEN_ID, 'params', opening.problem)))
        this.#refuse()
        return
      }
      waiting.program = program
      waiting.opening = opening.value
      const known = this.#permission !== null && isSameProgram(this.#permission.program, program) ? this.#permission : { program, verdict: null, asked: 0 }
      this.#permission = known
      if (known.verdict !== null || known.asked >= MOST_ASKED || opening.value.tmux) {
        this.#decide(waiting, known)
        return
      }
      const server = await serverOf(program).catch(() => null)
      if (isOver()) return
      this.#permission = { ...known, asked: known.asked + 1 }
      waiting.question = ask(server)
    } catch {
      // Nobody can tell who is in front, so nobody can be asked about.
      if (!isOver()) this.#refuse()
    }
  }

  #decide({ secret, heardAt, program, opening }: Waiting, { verdict }: Permission): void {
    // A scene would lie anywhere in a window that tmux has divided (R3).
    if (verdict !== 'allowed' || program === null || opening === null || opening.tmux) {
      this.#refuse()
      return
    }
    this.#waiting = null
    const { write, waiting, now, after, admit, onLight } = this.#options
    const wire = new StreamWire({ write, waiting, now, after, heardAt, onHangUp: (how) => { this.#hungUp(wire, how) } })
    const connection = admit(wire, opening)
    // There are too many programs: it has heard so.
    if (connection.admission === null) return
    this.#light = { secret, program, wire, connection }
    onLight(true)
    this.#watch()
  }

  /** The interface lets the program go. */
  #hungUp(wire: StreamWire, how: 'finish' | 'cut'): void {
    const light = this.#light
    if (light?.wire !== wire) {
      if (how === 'finish') this.#end('refused')
      return
    }
    this.#endLight()
    if (how === 'finish') this.#end('off')
    // It does not read, so it hears of it when it does.
    else this.#lost = withSecret(this.#lost, light.secret)
  }

  async #obey({ wire, connection }: Light, heard: Exclude<StreamHeard, { kind: 'hello' | 'open' | 'ended' | 'reset' }>): Promise<void> {
    if (heard.kind === 'bye') {
      this.#endLight()
      return
    }
    wire.heard()
    const refuse = (ids: readonly (string | number | null)[]): void => {
      wire.answer(ids.map((id) => encodeError(id, 'tooFast', TOO_FAST)))
      // Whoever asks without end and reads nothing is let go, as on a socket.
      if (wire.unread > API_LIMITS.unreadBytes) connection.cut()
    }
    if (heard.kind === 'dropped') refuse(heard.ids)
    else if (heard.kind === 'long') connection.received(TOO_LONG)
    else if (heard.kind === 'call') {
      if (wire.isListening) {
        connection.received(Buffer.from(`${heard.text.replaceAll('\n', ' ')}\n`))
        await connection.idle()
        return
      }
      // On a socket it would stay where it is. Here it would hold up the text, so it is not carried out (REMOTE-05).
      const { id } = readMessage(heard.text)
      if (id !== undefined) refuse([id])
    }
  }

  /** Whoever comes back is told once, and begins again with hello. */
  async #tellLost(secret: string): Promise<void> {
    if (!isIn(this.#lost, secret) || this.#isTelling) return
    this.#isTelling = true
    const canRead = await this.#options.canRead()
    this.#isTelling = false
    if (!canRead || this.#isDeaf || !isIn(this.#lost, secret)) return
    this.#lost = without(this.#lost, secret)
    this.#end('gone')
  }

  /** Whoever was there is not in front any more, or silent. Should they still be there, they will hear of it. */
  #leave(): void {
    for (const one of [this.#light, this.#waiting]) if (one !== null) this.#lost = withSecret(this.#lost, one.secret)
    this.#stopWaiting()
    this.#endLight()
  }

  #refuse(): void {
    this.#stopWaiting()
    this.#end('refused')
  }

  #stopWaiting(): void {
    const question = this.#waiting?.question ?? null
    this.#waiting = null
    if (question !== null) this.#options.withdraw(question)
  }

  #endLight(): void {
    const light = this.#light
    if (light === null) return
    this.#light = null
    light.wire.dispose()
    light.connection.lost()
    this.#options.onLight(false)
  }

  /** Whoever had the monitor, or has asked for it, hears that the user has ended that. If they may be gone they hear it when they come back. */
  #sayOff(secret: string, program: FrontProgram | null, silence: number): void {
    const later = (): void => { this.#lost = withSecret(this.#lost, secret) }
    if (program === null || silence >= QUIET_SECONDS) {
      later()
      return
    }
    void this.#isInFront(program).then((isThere) => {
      if (isThere && !this.#isDeaf) this.#end('off')
      else later()
    })
  }

  /** Its end may not have been seen yet, and what we say would be typed into a shell (REMOTE-32). */
  async #isInFront(program: FrontProgram): Promise<boolean> {
    return isSameProgram(await this.#options.inFront().catch(() => null), program)
  }

  #end(reason: EndReason): void {
    this.#options.write(encodeEnd(reason))
  }

  /** Looks again in half a second, or when the silence has lasted long enough. */
  #watch(): void {
    if (this.#stopWatch !== null || (this.#light === null && this.#waiting === null)) return
    const wait = Math.max(0, Math.min(LOOK_SECONDS, GONE_SECONDS - this.#silence))
    this.#stopWatch = this.#options.after(wait, () => {
      this.#stopWatch = null
      // The sum of many waits may be a trifle short.
      if (this.#silence >= GONE_SECONDS - 0.001) this.#leave()
      else void this.#lookInFront()
      this.#watch()
    })
  }

  get #silence(): number {
    if (this.#light !== null) return this.#light.wire.silence
    return this.#waiting === null ? 0 : this.#options.now() - this.#waiting.heardAt
  }

  async #lookInFront(): Promise<void> {
    const held = this.#light ?? this.#waiting
    if (this.#isLooking || held?.program == null) return
    this.#isLooking = true
    // When nobody can tell, the next look will.
    const front = await this.#options.inFront().catch(() => held.program)
    this.#isLooking = false
    if ((this.#light ?? this.#waiting) === held && !isSameProgram(front, held.program)) this.#leave()
  }
}
