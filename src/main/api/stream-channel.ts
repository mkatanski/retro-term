import { API_LIMITS, encodeEnd, encodeHi, encodeSay, parseOpening, type EndReason, type Opening, type RemoteVerdict, type StreamHeard } from '@shared/api'
import { timingSafeEqual } from 'node:crypto'
import { isSameProgram, isSameServer, type FrontProgram, type Server } from '../servers'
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
/** A program opens with its secret as soon as it has it. Later it is a file or a log that says it (REMOTE-23). */
const SECRET_SECONDS = 60
/** A program that asks and withdraws again and again has had its answer after so many times. */
const MOST_ASKED = 3
/** A line that `ApiConnection` finds too long, whatever the program had in it. */
const TOO_LONG = Buffer.from(`${'x'.repeat(API_LIMITS.lineBytes + 1)}\n`)

/** Where the ssh in front goes. */
export interface FrontServer {
  /** As the question names it. Never compared: two of them may look alike. */
  readonly name: string
  /** Null when there is any doubt that ssh has checked it (REMOTE-21): then it is neither trusted nor recognised. */
  readonly sure: Server | null
}

/** The list of the servers that are not asked about. */
export interface Trust {
  has(server: Server): boolean
  add(server: Server): void
}

export interface StreamChannelOptions {
  /** Types it into the terminal. */
  readonly write: (text: string) => void
  /** Writes that the terminal has not taken yet. */
  readonly waiting: () => number
  /** Whether a program there would read an answer (REMOTE-03). */
  readonly canRead: () => Promise<boolean>
  /** Null while a shell waits at its prompt. */
  readonly inFront: () => Promise<FrontProgram | null>
  /** Null when it has none, or not even its name is known. */
  readonly serverOf: (program: FrontProgram) => Promise<FrontServer | null>
  readonly trust: Trust
  /** The user wants to be asked about nobody (REMOTE-13, TRUSTED). */
  readonly isOnlyTrusted: () => boolean
  readonly admit: (wire: ApiWire, opening: Opening) => ApiConnection
  /** Puts the question to the user and returns its number. */
  readonly ask: (server: string | null, mayTrust: boolean) => number
  /** Nobody is there any more who would hear the answer. */
  readonly withdraw: (question: number) => void
  readonly onLight: (on: boolean) => void
  /** A program on this server has the monitor, and the user has not been asked about it (REMOTE-24). */
  readonly onBegun: (server: string, program: FrontProgram) => void
  /** Seconds. */
  readonly now: () => number
  /** Returns what calls it off. */
  readonly after: (seconds: number, run: () => void) => () => void
  readonly secret: () => string
}

/**
 * What the user has said about one program in front. It holds for as long as that runs (REMOTE-14). That its server is
 * trusted does not stand here: the list is asked each time, so that nothing is left of a server that was taken off it.
 */
interface Permission {
  readonly program: FrontProgram
  /** Once known it stays, for this ssh stays where it is whatever its configuration says later. */
  readonly server: FrontServer | null
  readonly verdict: 'allowed' | 'refused' | null
  readonly asked: number
  /** The user has answered a question about it, and so has read the name of the server. */
  readonly isNamed: boolean
}

const newPermission = (program: FrontProgram): Permission => ({ program, server: null, verdict: null, asked: 0, isNamed: false })

/** Given out with a `hi`, and not used yet. */
interface Issued {
  readonly secret: string
  /** Who was in front then. For whoever comes later in the same terminal it is worth nothing. */
  readonly program: FrontProgram
  readonly at: number
}

/** Has said `open` and has no answer yet. */
interface Waiting {
  readonly secret: string
  heardAt: number
  readonly program: FrontProgram
  opening: Opening | null
  question: number | null
  /** The question that was asked had ALWAYS in it. */
  mayTrust: boolean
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
  #issued: readonly Issued[] = []
  /** The secret of the last `open`, while nobody knows yet whether it was its own. */
  #opening: string | null = null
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
    else if (kind === 'ended' || kind === 'reset') {
      // Whoever has been given one of these has ended. A game may well reset its terminal before it opens.
      if (kind === 'ended') this.#issued = []
      this.#leave()
    }
    // The answer of the user may take long, and the game goes on meanwhile.
    else if (kind === 'open') void this.#open(heard.secret, heard.text)
    else if (kind === 'bye' && this.#opening !== null && isSame(this.#opening, heard.secret)) this.#opening = null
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
    // It is answered, so there is nothing to withdraw.
    waiting.question = null
    // Whoever says ALWAYS where it was not to be had is no user, and gets a no.
    const trusted = verdict === 'always' && waiting.mayTrust ? this.#permission.server?.sure ?? null : null
    this.#permission = { ...this.#permission, verdict: trusted !== null ? null : verdict === 'once' ? 'allowed' : 'refused', isNamed: true }
    if (trusted !== null) this.#options.trust.add(trusted)
    this.#goOn(waiting, this.#permission.program)
  }

  /**
   * The list of trusted servers is another one, or the user wants to be asked about nobody. Counts at once, for the light
   * and for a question that waits (REMOTE-13, REMOTE-25). `gone`: servers that were taken off the list.
   */
  trustChanged(gone: readonly Server[] = []): void {
    if (this.#permission === null) return
    const { server, verdict } = this.#permission
    const isGone = gone.some((one) => server?.sure != null && isSameServer(one, server.sure))
    if (verdict === 'allowed' && (isGone || this.#options.isOnlyTrusted())) this.#permission = { ...this.#permission, verdict: null }
    const waiting = this.#waiting
    if (this.#isAllowed(this.#permission)) {
      if (waiting === null || waiting.question === null) return
      this.#withdraw(waiting)
      this.#goOn(waiting, this.#permission.program)
    } else if (this.#light !== null || (waiting !== null && waiting.question !== null && this.#options.isOnlyTrusted())) this.#dismiss()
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
    this.#era += 1
    this.#permission = null
    this.#issued = []
    this.#lost = []
    this.#dismiss()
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
    const { canRead, inFront, secret: make, write, now } = this.#options
    const era = this.#era
    const [isHeard, program] = await Promise.all([canRead(), inFront().catch(() => null)])
    if (!isHeard || program === null || this.#isDeaf || era !== this.#era) return
    const secret = make()
    this.#issued = [...this.#issued, { secret, program, at: now() }].slice(-MOST_SECRETS)
    write(encodeHi(secret))
  }

  async #open(secret: string, text: string): Promise<void> {
    const { now, inFront, write, serverOf } = this.#options
    const issued = this.#issued.find((one) => isSame(one.secret, secret))
    if (issued === undefined) {
      if (this.#light?.secret !== secret && this.#waiting?.secret !== secret) await this.#tellLost(secret)
      return
    }
    // Each opens once.
    this.#issued = this.#issued.filter((one) => one !== issued)
    if (now() - issued.at > SECRET_SECONDS) return
    const heardAt = now()
    const era = this.#era
    this.#opening = secret
    // Null when nobody can tell who is in front.
    const front = await inFront().then((program) => ({ program }), () => null)
    if (this.#opening !== secret || this.#isDeaf || era !== this.#era) return
    this.#opening = null
    // Somebody else was given this secret, or only a shell is there, which would get the answer.
    if (front !== null && !isSameProgram(front.program, issued.program)) return
    // Only now ends what was there before (REMOTE-02).
    this.#stopWaiting()
    this.#endLight()
    const { program } = issued
    const waiting: Waiting = { secret, heardAt, program, opening: null, question: null, mayTrust: false }
    this.#waiting = waiting
    this.#watch()
    if (front === null) {
      this.#refuse()
      return
    }
    const opening = readOpening(text)
    if ('problem' in opening) {
      write(encodeSay(encodeError(OPEN_ID, 'params', opening.problem)))
      this.#refuse()
      return
    }
    waiting.opening = opening.value
    const known = this.#permission !== null && isSameProgram(this.#permission.program, program) ? this.#permission : newPermission(program)
    this.#permission = known
    if (known.verdict !== null || known.server !== null || opening.value.tmux) {
      this.#proceed(waiting)
      return
    }
    const server = await serverOf(program).catch(() => null)
    if (this.#waiting !== waiting) return
    this.#permission = { ...known, server }
    // That may have taken a while, and whatever is said now is said without the user: a yes, or under TRUSTED a no.
    this.#goOn(waiting, program)
  }

  /** By the word of the user for this program, or because its server is on the list. A no for this program goes before that. */
  #isAllowed({ verdict, server }: Permission): boolean {
    return verdict === 'allowed' || (verdict === null && server?.sure != null && this.#options.trust.has(server.sure))
  }

  /** Later than `open`: whether anybody is still there has to be seen first, for a shell would get what we say (REMOTE-32). */
  #goOn(waiting: Waiting, program: FrontProgram): void {
    // Should somebody be there after all, they ask again, and the answer is known by then.
    if (this.#silence >= QUIET_SECONDS) {
      this.#leave()
      return
    }
    void this.#isInFront(program).then((isThere) => {
      if (this.#waiting !== waiting) return
      // To look takes a moment as well.
      if (isThere && this.#silence < QUIET_SECONDS) this.#proceed(waiting)
      else this.#leave()
    })
  }

  /** What becomes of an `open`, as things are at this moment. */
  #proceed(waiting: Waiting): void {
    const permission = this.#permission
    const { program, opening } = waiting
    // A scene would lie anywhere in a window that tmux has divided (R3).
    if (permission === null || opening === null || opening.tmux) this.#refuse()
    else if (this.#isAllowed(permission)) this.#switchOn(waiting, program, opening, permission)
    else if (permission.verdict !== null || permission.asked >= MOST_ASKED || this.#options.isOnlyTrusted()) this.#refuse()
    else {
      const { server } = permission
      this.#permission = { ...permission, asked: permission.asked + 1 }
      waiting.mayTrust = server?.sure != null
      waiting.question = this.#options.ask(server?.name ?? null, waiting.mayTrust)
    }
  }

  #switchOn({ secret, heardAt }: Waiting, program: FrontProgram, opening: Opening, permission: Permission): void {
    this.#waiting = null
    const { write, waiting, now, after, admit, onLight, onBegun } = this.#options
    const wire = new StreamWire({ write, waiting, now, after, heardAt, onHangUp: (how) => { this.#hungUp(wire, how) } })
    const connection = admit(wire, opening)
    // There are too many programs: it has heard so.
    if (connection.admission === null) return
    this.#light = { secret, program, wire, connection }
    onLight(true)
    // Each time, for its line may have been cut before anybody has seen it. The page tells it once (REMOTE-24, NFR-08).
    if (!permission.isNamed && permission.server !== null) onBegun(permission.server.name, program)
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
    this.#opening = null
    for (const one of [this.#light, this.#waiting]) if (one !== null) this.#lost = withSecret(this.#lost, one.secret)
    this.#stopWaiting()
    this.#endLight()
  }

  #refuse(): void {
    this.#stopWaiting()
    this.#end('refused')
  }

  /** Whoever has the monitor, or has asked for it, is let go and hears that it was the user. */
  #dismiss(): void {
    const held = this.#light ?? this.#waiting
    const silence = this.#silence
    this.#stopWaiting()
    this.#endLight()
    if (held !== null) this.#sayOff(held.secret, held.program, silence)
  }

  #stopWaiting(): void {
    const waiting = this.#waiting
    this.#waiting = null
    if (waiting !== null) this.#withdraw(waiting)
  }

  #withdraw(waiting: Waiting): void {
    const { question } = waiting
    waiting.question = null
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
  #sayOff(secret: string, program: FrontProgram, silence: number): void {
    const later = (): void => { this.#lost = withSecret(this.#lost, secret) }
    if (silence >= QUIET_SECONDS) {
      later()
      return
    }
    const { now } = this.#options
    const from = now()
    void this.#isInFront(program).then((isThere) => {
      if (isThere && !this.#isDeaf && silence + now() - from < QUIET_SECONDS) this.#end('off')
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
    if (this.#isLooking || held === null) return
    this.#isLooking = true
    // When nobody can tell, the next look will.
    const front = await this.#options.inFront().catch(() => held.program)
    this.#isLooking = false
    if ((this.#light ?? this.#waiting) === held && !isSameProgram(front, held.program)) this.#leave()
  }
}
