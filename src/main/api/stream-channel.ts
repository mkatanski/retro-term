import {
  API_LIMITS, encodeEnd, encodeHi, encodeSay, parseOpening, tagOf,
  type EndReason, type Opening, type PartState, type RemoteVerdict, type ScreenPart, type StreamHeard, type Typed,
} from '@shared/api'
import { timingSafeEqual } from 'node:crypto'
import { isSameProgram, isSameServer, type FrontProgram, type Server } from '../servers'
import { TOO_FAST, type ApiConnection, type ApiWire } from './api-connection'
import { OPEN_ID } from './api-service'
import type { HandWatch, Unit } from './hand-watch'
import { encodeError, readMessage } from './json-rpc'
import { ORDER_SECONDS, StreamPane } from './stream-pane'
import { StreamReceipts } from './stream-receipts'
import { sealOf, secretOf } from './stream-secrets'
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
/** Of the programs in one tmux on this Mac, each of which has a yes or a no of its own. */
const MOST_PERMISSIONS = 32
/** Where two terminals show one tmux, the one that is used answers first (docs/PRD-remote.md, section 11). */
const IDLE_SECONDS = 20
const MODEST_SECONDS = 0.4
/** In tmux a hi may go to another pane. After so many that nobody has made use of they come at ever longer intervals. */
const MOST_UNUSED = 3
/** The same for a program that says nothing of tmux, and may well lie about that. */
const MOST_UNUSED_ELSEWHERE = 24
/** Whoever confirms nothing of what we say for so long does not get it, whatever it says of tmux. */
export const UNCONFIRMED_SECONDS = 10
export const LONGEST_PAUSE = 300
/** An answer to `open` that has got there is not asked for any more. */
const GREET_SECONDS = 1
/** A program says something every second. */
const LATELY_SECONDS = 1.5
/** An event that has no meaning but its receipt. */
const WAITING = JSON.stringify({ jsonrpc: '2.0', method: 'waiting' })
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
  /** What the user types there may turn tmux to another pane. */
  readonly hand: Pick<HandWatch, 'count' | 'since' | 'isOpen' | 'orderedAt' | 'typedAt'>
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
  /** Where these parts of the screen are is worth knowing from now on, and of no others (docs/PRD-remote.md, 4.5). */
  readonly onWatch: (parts: readonly ScreenPart[]) => void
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
  /** In tmux on this Mac nobody knows more of a program than its key, so each has a permission of its own; else null. */
  readonly seal: string | null
  /** Once known it stays, for this ssh stays where it is whatever its configuration says later. */
  readonly server: FrontServer | null
  readonly verdict: 'allowed' | 'refused' | null
  readonly asked: number
  /** The user has answered a question about it, and so has read the name of the server. */
  readonly isNamed: boolean
}

/** Given out with a `hi`, and not used yet. */
interface Issued {
  readonly seal: string
  readonly given: string
  readonly isTmux: boolean
  /** Who was in front then. For whoever comes later in the same terminal it is worth nothing. */
  readonly program: FrontProgram
  readonly at: number
  /** HandWatch.count. */
  readonly count: number
}

/** Somebody who has said `open`, for as long as we may have to say something to them. */
interface Party {
  readonly secret: string
  readonly seal: string
  readonly program: FrontProgram
  /** Null without tmux: then whatever we say gets there. */
  readonly pane: StreamPane | null
  /** For whoever has no pane; those with one have more to confirm. */
  readonly receipts: StreamReceipts
  part: ScreenPart | null
  /** Something that it has said never got here, or something for it was let go. */
  hasGap: boolean
  /** It has been told to begin anew. Nothing else is said to it. */
  isOver: boolean
}

/** Has said `open` and has no answer yet. */
interface Waiting {
  readonly party: Party
  heardAt: number
  opening: Opening | null
  question: number | null
  /** The question that was asked had ALWAYS in it. */
  mayTrust: boolean
}

/** Works the monitor. */
interface Light {
  readonly party: Party
  readonly wire: StreamWire
  readonly connection: ApiConnection
}

const isSame = (one: string, other: string): boolean => one.length === other.length && timingSafeEqual(Buffer.from(one), Buffer.from(other))
const isOf = (secret: string) => ({ party }: { readonly party: Party }): boolean => isSame(party.secret, secret)
const isActive = ({ pane }: Party): boolean => pane === null || pane.talk === 'yes'
const mayTalk = (party: Party): boolean => !party.isOver && isActive(party)
const typedOf = (heard: StreamHeard): Typed | null => (heard.kind === 'here' ? heard.typed : null)
const isAlive = ({ pane }: Party): boolean => pane !== null && pane.silence < QUIET_SECONDS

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
  #lost: readonly Party[] = []
  /** Of the program in front. */
  #permissions: readonly Permission[] = []
  /** Questions since the last yes. */
  #unanswered = 0
  /** HandWatch.count when a program in tmux had last proven that nothing waits for its second part. */
  #settledCount = -1
  /** In tmux: each `hi` that no `open` has followed, and when the last one was said. */
  #unused = { count: 0, at: Number.NEGATIVE_INFINITY, program: null as FrontProgram | null }
  #waiting: Waiting | null = null
  #light: Light | null = null
  #isDeaf = false
  /** Grows with every switching off: nothing that was on its way before counts afterwards. */
  #era = 0
  #isTelling = false
  #isLooking = false
  #stopWatch: (() => void) | null = null
  #watched = '[]'

  constructor(options: StreamChannelOptions) {
    this.#options = options
  }

  /** Resolves when what stands behind it in the text may follow: for a call when it has been carried out (REMOTE-06). */
  async hear(heard: StreamHeard): Promise<void> {
    if (this.#isDeaf) return
    const { kind } = heard
    if (kind === 'hello') await this.#greet(heard)
    else if (kind === 'ended' || kind === 'reset') {
      // It may be a shell in tmux that says so, of a program of its own, or the one behind tmux.
      if (kind === 'ended' && (this.#light ?? this.#waiting)?.party.program.isTmux === true) {
        await this.#lookInFront()
        return
      }
      // Whoever has been given one of these has ended. A game may well reset its terminal before it opens.
      if (kind === 'ended') this.#issued = []
      this.#leave()
    }
    // The answer of the user may take long, and the game goes on meanwhile.
    else if (kind === 'open') void this.#open(heard)
    else if (kind === 'bye' && this.#opening !== null && isSame(this.#opening, heard.secret)) this.#opening = null
    else if (this.#light !== null && isOf(heard.secret)(this.#light)) await this.#obey(this.#light, heard)
    else if (this.#waiting !== null && isOf(heard.secret)(this.#waiting)) {
      if (kind === 'bye') this.#stopWaiting()
      else this.#stillWaits(this.#waiting, typedOf(heard))
    } else if (kind === 'bye') this.#forget(heard.secret)
    else {
      this.#listen(this.#findLost(heard.secret), typedOf(heard))
      await this.#tellLost(heard.secret)
    }
  }

  /** The user has typed this. */
  typed(units: readonly Unit[]): void {
    for (const { pane } of this.#parties) if (pane !== null) for (const unit of units) pane.typed(unit)
  }

  /** The page has looked where this part is. */
  found(marks: string, state: PartState): void {
    for (const party of this.#parties) if (party.part?.marks === marks) party.pane?.found(state)
    const light = this.#light
    if (light?.party.part?.marks === marks) {
      this.#try(light.party)
      light.wire.look()
      this.#tellGap(light.party)
      return
    }
    // It has been heard a moment ago, and could not be answered then.
    const lost = this.#lost.find(({ part, pane }) => part?.marks === marks && pane !== null && pane.silence < LATELY_SECONDS)
    if (state === 'active' && lost !== undefined) void this.#tellLost(lost.secret)
    if (this.#waiting?.party.part?.marks === marks) this.#followQuestion(this.#waiting)
  }

  /** The user has answered. */
  answer(question: number, verdict: RemoteVerdict): void {
    const waiting = this.#waiting
    if (waiting?.question !== question || waiting.question === null) return
    // It is answered, so there is nothing to withdraw.
    waiting.question = null
    const permission = this.#permissionOf(waiting.party)
    // Whoever says ALWAYS where it was not to be had is no user, and gets a no.
    const trusted = verdict === 'always' && waiting.mayTrust ? permission.server?.sure ?? null : null
    this.#learn({ ...permission, verdict: trusted !== null ? null : verdict === 'once' ? 'allowed' : 'refused', isNamed: true })
    if (verdict === 'once') this.#unanswered = 0
    if (trusted !== null) this.#options.trust.add(trusted)
    this.#goOn(waiting)
  }

  /**
   * The list of trusted servers is another one, or the user wants to be asked about nobody. Counts at once, for the light
   * and for a question that waits (REMOTE-13, REMOTE-25). `gone`: servers that were taken off the list.
   */
  trustChanged(gone: readonly Server[] = []): void {
    const isOnlyTrusted = this.#options.isOnlyTrusted()
    const isGone = ({ server }: Permission): boolean => gone.some((one) => server?.sure != null && isSameServer(one, server.sure))
    this.#permissions = this.#permissions.map((one) => (one.verdict === 'allowed' && (isOnlyTrusted || isGone(one)) ? { ...one, verdict: null } : one))
    if (this.#light !== null && !this.#isAllowed(this.#permissionOf(this.#light.party))) this.#dismissLight()
    const waiting = this.#waiting
    if (waiting === null || waiting.question === null) return
    if (this.#isAllowed(this.#permissionOf(waiting.party))) {
      this.#withdraw(waiting)
      this.#goOn(waiting)
    } else if (isOnlyTrusted) this.#dismissWaiting()
  }

  /** The user wants the monitor back, and is not asked by this program again (REMOTE-16). */
  takeBack(): void {
    if (this.#light === null) return
    this.#learn({ ...this.#permissionOf(this.#light.party), verdict: 'refused' })
    this.#dismissLight()
  }

  /** Programs are switched off: whoever is there hears of it, and nothing that was said before counts. */
  switchOff(): void {
    this.#era += 1
    this.#permissions = []
    this.#issued = []
    this.#lost = []
    this.#dismissWaiting()
    this.#dismissLight()
    this.#watchParts()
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

  get #parties(): readonly Party[] {
    return [this.#light?.party, this.#waiting?.party, ...this.#lost].filter((party) => party !== undefined)
  }

  /** Not at the prompt of a shell, and not where whole lines are read: there it would stay for whoever comes next (REMOTE-03). */
  async #greet({ seal, isTmux }: Extract<StreamHeard, { kind: 'hello' }>): Promise<void> {
    const { now, hand, after } = this.#options
    const era = this.#era
    const from = now()
    // It has said so before the user gave an order to tmux, and another pane may be active by now. Or the order waits for its key.
    // Neither is so when a program has got that very key.
    const hasOrder = (): boolean => isTmux && hand.count !== this.#settledCount && (hand.isOpen || hand.orderedAt > from - ORDER_SECONDS)
    const give = (program: FrontProgram | null): void => {
      // In a tmux on this Mac a program that knows nothing of it could not have been heard.
      if (program === null || (program.isTmux === true && !isTmux) || this.#isDeaf || era !== this.#era || hasOrder()) return
      // On a busy Mac it may have taken long to find out who is there (REMOTE-32).
      if (now() - from >= QUIET_SECONDS) return
      if (!this.#mayGive(program, isTmux)) return
      const given = this.#options.secret()
      this.#issued = [...this.#issued, { seal, given, isTmux, program, at: now(), count: hand.count }].slice(-MOST_SECRETS)
      this.#options.write(encodeHi(tagOf(seal), given))
    }
    const program = await this.#reader()
    if (!isTmux || from - hand.typedAt <= IDLE_SECONDS) give(program)
    // By then somebody else may be there.
    else if (program !== null) after(MODEST_SECONDS, () => { void this.#reader().then(give) })
  }

  /** The program in front, if it would read an answer. */
  async #reader(): Promise<FrontProgram | null> {
    const { canRead, inFront } = this.#options
    const [isHeard, program] = await Promise.all([canRead(), inFront().catch(() => null)])
    return isHeard ? program : null
  }

  /** A program whose pane is not active never makes use of a `hi`: that goes to its neighbour, and must not do so for ever. */
  #mayGive(program: FrontProgram, isTmux: boolean): boolean {
    const { now } = this.#options
    const most = isTmux ? MOST_UNUSED : MOST_UNUSED_ELSEWHERE
    const { count, at } = isSameProgram(this.#unused.program, program) ? this.#unused : { count: 0, at: Number.NEGATIVE_INFINITY }
    if (count >= most && now() - at < Math.min(LONGEST_PAUSE, 2 ** (count - most + 1))) return false
    this.#unused = { count: count + 1, at: now(), program }
    return true
  }

  async #open({ secret, key, text }: Extract<StreamHeard, { kind: 'open' }>): Promise<void> {
    const { now, inFront, serverOf, hand } = this.#options
    const seal = sealOf(key)
    const issued = this.#issued.find((one) => isSame(one.seal, seal) && isSame(secretOf(key, one.given), secret))
    if (issued === undefined) {
      await this.#openAgain(secret)
      return
    }
    // Each opens once.
    this.#issued = this.#issued.filter((one) => one !== issued)
    if (now() - issued.at > SECRET_SECONDS) return
    const { program, isTmux } = issued
    this.#unused = { ...this.#unused, count: 0 }
    const heardAt = now()
    const opening = readOpening(text)
    const part = 'value' in opening ? opening.value.part : null
    const makeParty = (): Party => {
      const pane = isTmux || part !== null ? new StreamPane({ now, givenAt: issued.at, answeredAt: heardAt }) : null
      const units = hand.since(issued.count)
      if (units === null) pane?.lose()
      else for (const { unit, at } of units) pane?.typed(unit, at)
      return { secret, seal, program, pane, receipts: new StreamReceipts(now, heardAt), part, hasGap: false, isOver: false }
    }
    const era = this.#era
    this.#opening = secret
    // Null when nobody can tell who is in front.
    const front = await inFront().then((found) => ({ program: found }), () => null)
    if (this.#isDeaf || era !== this.#era) return
    if (this.#opening !== secret) {
      // Another one was faster. This one hears that it has to begin anew, unless it has said bye.
      if (this.#opening !== null && isTmux) this.#lose(makeParty())
      return
    }
    this.#opening = null
    // Somebody else was given this secret, or only a shell is there, which would get the answer.
    if (front !== null && !isSameProgram(front.program, program)) return
    const party = makeParty()
    // Its answer has come late, and the user has gone on to another pane. What is asked or seen there is not for this one to end.
    if (!isActive(party)) {
      this.#lose(party)
      return
    }
    // Beside a program in tmux there is none that has the whole screen.
    if (party.pane === null && this.#parties.some(isAlive)) return
    // Only now ends what was there before (REMOTE-02). In tmux another one may still run beside this one. It keeps the
    // monitor until this one gets it, and hears of the question that is gone when its pane is active again.
    const asked = this.#waiting?.party
    this.#stopWaiting()
    if (asked?.pane != null && asked.seal !== seal) this.#lose(asked)
    if (this.#light?.party.pane == null || this.#light.party.seal === seal) this.#endLight()
    const waiting: Waiting = { party, heardAt, opening: null, question: null, mayTrust: false }
    this.#waiting = waiting
    this.#watchParts()
    this.#watch()
    if (front === null) {
      this.#refuse()
      return
    }
    const problem = 'problem' in opening ? opening.problem : isTmux && part === null ? 'part must be there in tmux' : null
    if (problem !== null || 'problem' in opening) {
      if (mayTalk(party) && this.#silenceOf(waiting) < QUIET_SECONDS) this.#options.write(encodeSay(tagOf(seal), this.#receipt(), encodeError(OPEN_ID, 'params', problem ?? '')))
      this.#refuse()
      return
    }
    waiting.opening = opening.value
    const known = this.#permissionOf(party)
    this.#learn(known)
    if (known.verdict !== null || known.server !== null) {
      this.#proceed(waiting)
      return
    }
    const server = await serverOf(program).catch(() => null)
    if (this.#waiting !== waiting) return
    this.#learn({ ...this.#permissionOf(party), server })
    // That may have taken a while, and whatever is said now is said without the user: a yes, or under TRUSTED a no.
    this.#goOn(waiting)
  }

  /** In tmux a program says `open` until it has an answer, for either of them may have got lost. */
  async #openAgain(secret: string): Promise<void> {
    if (this.#light !== null && isOf(secret)(this.#light)) {
      const { party, wire } = this.#light
      if (!this.#isReached(this.#light)) return
      // The answer has gone to somebody else, and by now it is an old one.
      if (wire.greetedAt !== null && this.#options.now() - wire.greetedAt >= GREET_SECONDS + (party.pane?.wait ?? 0)) party.hasGap = true
      this.#tellGap(party)
    } else if (this.#waiting !== null && isOf(secret)(this.#waiting)) this.#stillWaits(this.#waiting, null)
    else if (this.#opening !== secret) {
      this.#listen(this.#findLost(secret))
      await this.#tellLost(secret)
    }
  }

  /** Whoever says something is there, and may have got what we have said. */
  #listen(party: Party | undefined, typed: Typed | null = null): void {
    if (party === undefined) return
    party.pane?.heard(typed)
    party.receipts.heard()
    if (typed !== null) party.receipts.confirm(typed.receipt)
    if (party.pane?.isSure === true) this.#settledCount = this.#options.hand.count
    this.#try(party)
  }

  /** In tmux nobody knows who gets it after an order. So an empty line goes ahead, and all else follows when that is confirmed. */
  #try({ pane, seal, isOver }: Party): void {
    if (pane === null || isOver || !pane.wantsTry) return
    const receipt = this.#receipt()
    this.#options.write(encodeSay(tagOf(seal), receipt, WAITING))
    pane.said([receipt])
  }

  #stillWaits(waiting: Waiting, typed: Typed | null): void {
    waiting.heardAt = this.#options.now()
    this.#listen(waiting.party, typed)
    this.#followQuestion(waiting)
  }

  /**
   * In tmux a question is only there while its program has the keyboard, so that nobody says yes to the one and means the
   * other. Afterwards the program has to begin anew: only a `hi` that it has got proves that its pane is active again.
   */
  #followQuestion({ party, question }: Waiting): void {
    if (question !== null && party.pane?.talk === 'no') this.#loseWaiting()
  }

  /** Nobody can foresee it. */
  #receipt(): string {
    return this.#options.secret().slice(-8)
  }

  #permissionOf({ program, seal }: Pick<Party, 'program' | 'seal'>): Permission {
    const own = program.isTmux === true ? seal : null
    return this.#permissions.find((one) => isSameProgram(one.program, program) && one.seal === own)
      ?? { program, seal: own, server: null, verdict: null, asked: 0, isNamed: false }
  }

  /** Whoever was in front before is forgotten. */
  #learn(permission: Permission): void {
    const { program, seal } = permission
    const others = this.#permissions.filter((one) => isSameProgram(one.program, program))
    if (others.length === 0) this.#unanswered = 0
    const all = [...others.filter((one) => one.seal !== seal), permission]
    // What the user has said is the last to be forgotten: anybody in tmux can make keys.
    const least = all.find((one) => one.verdict === null && one !== permission) ?? all[0]
    this.#permissions = all.length > MOST_PERMISSIONS ? all.filter((one) => one !== least) : all
  }

  /** By the word of the user for this program, or because its server is on the list. A no for this program goes before that. */
  #isAllowed({ verdict, server }: Permission): boolean {
    return verdict === 'allowed' || (verdict === null && server?.sure != null && this.#options.trust.has(server.sure))
  }

  /** Later than `open`: whether anybody is still there has to be seen first, for a shell would get what we say (REMOTE-32). */
  #goOn(waiting: Waiting): void {
    // Should somebody be there after all, they ask again, and the answer is known by then.
    if (this.#silenceOf(waiting) >= QUIET_SECONDS) {
      this.#loseWaiting()
      return
    }
    void this.#isInFront(waiting.party.program).then((isThere) => {
      if (this.#waiting !== waiting) return
      // To look takes a moment as well.
      if (isThere && this.#silenceOf(waiting) < QUIET_SECONDS) this.#proceed(waiting)
      else this.#loseWaiting()
    })
  }

  /** What becomes of an `open`, as things are at this moment. */
  #proceed(waiting: Waiting): void {
    const { party, opening } = waiting
    const permission = this.#permissionOf(party)
    // A program in tmux can make a new key after each no.
    const isEnough = permission.asked >= MOST_ASKED || (permission.seal !== null && permission.asked === 0 && this.#unanswered >= MOST_ASKED)
    if (opening === null) this.#refuse()
    else if (this.#isAllowed(permission)) this.#switchOn(waiting, opening, permission)
    else if (permission.verdict !== null || isEnough || this.#options.isOnlyTrusted()) this.#refuse()
    else {
      const { server, asked } = permission
      this.#learn({ ...permission, asked: asked + 1 })
      // One game that is asked about again, because the user has been elsewhere, is still one.
      if (asked === 0) this.#unanswered += 1
      waiting.mayTrust = server?.sure != null
      waiting.question = this.#options.ask(server?.name ?? null, waiting.mayTrust)
    }
  }

  #switchOn({ party, heardAt }: Waiting, opening: Opening, permission: Permission): void {
    this.#waiting = null
    // It may be that of a neighbour in tmux, who gets it back with its pane.
    this.#loseLight()
    const { write, waiting, now, after, admit, onLight, onBegun } = this.#options
    const { pane } = party
    const wire = new StreamWire({
      write, waiting, now, after, heardAt, tag: tagOf(party.seal), receipt: () => this.#receipt(),
      onSaid: (receipts) => { (pane ?? party.receipts).said(receipts) },
      ...(pane === null ? {} : { talk: () => (party.isOver ? 'no' : pane.talk), onForgotten: () => { party.hasGap = true } }),
      onHangUp: (how) => { this.#hungUp(wire, party, how) },
    })
    const connection = admit(wire, opening)
    // There are too many programs: it has heard so.
    if (connection.admission === null) {
      this.#watchParts()
      return
    }
    this.#light = { party, wire, connection }
    onLight(true)
    // Each time, for its line may have been cut before anybody has seen it. The page tells it once (REMOTE-24, NFR-08).
    if (!permission.isNamed && permission.server !== null) onBegun(permission.server.name, party.program)
    this.#watchParts()
    this.#watch()
  }

  /** The interface lets the program go. */
  #hungUp(wire: StreamWire, party: Party, how: 'finish' | 'cut'): void {
    if (this.#light?.wire !== wire) {
      if (how === 'finish') this.#end(party, 'refused')
      return
    }
    this.#endLight()
    if (how === 'finish') this.#end(party, 'off')
    // It does not read, so it hears of it when it does.
    else this.#lose(party)
  }

  /** It is heard, whatever it says, and gets what it has missed. False when nothing of what we say gets there: it is let go. */
  #isReached({ party, wire, connection }: Light, typed: Typed | null = null): boolean {
    this.#listen(party, typed)
    if (party.pane === null && party.receipts.isOverdue(UNCONFIRMED_SECONDS)) {
      // It cannot have got what it might begin anew with either.
      this.#issued = []
      connection.cut()
      return false
    }
    wire.heard()
    return true
  }

  async #obey(light: Light, heard: Exclude<StreamHeard, { kind: 'hello' | 'open' | 'ended' | 'reset' }>): Promise<void> {
    const { party, wire, connection } = light
    if (heard.kind === 'bye') {
      this.#endLight()
      return
    }
    if (!this.#isReached(light, typedOf(heard))) return
    if (heard.kind === 'gap') party.hasGap = true
    this.#tellGap(party)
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
        // Its pane may have another size, and with it other marks.
        if (connection.part !== party.part) {
          party.part = connection.part
          this.#watchParts()
        }
        await connection.idle()
        return
      }
      // On a socket it would stay where it is. Here it would hold up the text, so it is not carried out (REMOTE-05).
      const { id } = readMessage(heard.text)
      if (id !== undefined) refuse([id])
    }
  }

  /** Its scenes may not be what it thinks they are, so it begins anew. Until then it keeps the monitor. */
  #tellGap(party: Party): void {
    if (party.isOver || !(party.hasGap || party.pane?.hasLost === true) || !isActive(party)) return
    party.isOver = true
    this.#options.write(encodeEnd(tagOf(party.seal), 'gone'))
  }

  #findLost(secret: string): Party | undefined {
    return this.#lost.find((party) => isSame(party.secret, secret))
  }

  #lose(party: Party): void {
    this.#lost = [...this.#lost.filter((one) => one !== party), party].slice(-MOST_SECRETS)
    this.#watchParts()
  }

  #forget(secret: string): void {
    this.#lost = this.#lost.filter((party) => !isSame(party.secret, secret))
    this.#watchParts()
  }

  /** Whoever comes back is told once, and begins again with hello. */
  async #tellLost(secret: string): Promise<void> {
    if (this.#findLost(secret) === undefined || this.#isTelling) return
    this.#isTelling = true
    const from = this.#options.now()
    const canRead = await this.#options.canRead()
    this.#isTelling = false
    const party = this.#findLost(secret)
    if (!canRead || this.#isDeaf || party === undefined || !isActive(party)) return
    if (Math.max(this.#options.now() - from, party.pane?.silence ?? 0) >= QUIET_SECONDS) return
    this.#forget(secret)
    if (!party.isOver) this.#options.write(encodeEnd(tagOf(party.seal), 'gone'))
  }

  /** Whoever was there is not in front any more, or silent. Should they still be there, they will hear of it. */
  #leave(): void {
    this.#opening = null
    this.#loseWaiting()
    this.#loseLight()
  }

  #loseWaiting(): void {
    const party = this.#waiting?.party
    this.#stopWaiting()
    if (party !== undefined) this.#lose(party)
  }

  #loseLight(): void {
    const party = this.#light?.party
    this.#endLight()
    if (party !== undefined) this.#lose(party)
  }

  #refuse(): void {
    const waiting = this.#waiting
    if (waiting === null) return
    // It may have taken long to find out who is there. Should the program still be, it hears of it when it says something (REMOTE-32).
    if (this.#silenceOf(waiting) >= QUIET_SECONDS) {
      this.#loseWaiting()
      return
    }
    this.#stopWaiting()
    this.#end(waiting.party, 'refused')
  }

  /** Whoever has the monitor is let go and hears that it was the user. */
  #dismissLight(): void {
    const light = this.#light
    if (light === null) return
    const silence = this.#silenceOf(light)
    this.#endLight()
    this.#sayOff(light.party, silence)
  }

  /** The same for whoever has asked for it. */
  #dismissWaiting(): void {
    const waiting = this.#waiting
    if (waiting === null) return
    const silence = this.#silenceOf(waiting)
    this.#stopWaiting()
    this.#sayOff(waiting.party, silence)
  }

  #stopWaiting(): void {
    const waiting = this.#waiting
    this.#waiting = null
    if (waiting === null) return
    this.#withdraw(waiting)
    this.#watchParts()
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
    this.#watchParts()
  }

  /** Whoever had the monitor, or has asked for it, hears that the user has ended that. If they may be gone they hear it when they come back. */
  #sayOff(party: Party, silence: number): void {
    if (silence >= QUIET_SECONDS) {
      this.#lose(party)
      return
    }
    const { now } = this.#options
    const from = now()
    void this.#isInFront(party.program).then((isThere) => {
      if (isThere && !this.#isDeaf && silence + now() - from < QUIET_SECONDS) this.#end(party, 'off')
      else this.#lose(party)
    })
  }

  /** Its end may not have been seen yet, and what we say would be typed into a shell (REMOTE-32). */
  async #isInFront(program: FrontProgram): Promise<boolean> {
    return isSameProgram(await this.#options.inFront().catch(() => null), program)
  }

  /** While another pane would get the word, it is kept until the program is heard from an active one: it hears `gone` then, and asks again. */
  #end(party: Party, reason: EndReason): void {
    if (mayTalk(party)) this.#options.write(encodeEnd(tagOf(party.seal), reason))
    else this.#lose(party)
  }

  /** Tells the page whose place matters. */
  #watchParts(): void {
    const parts = this.#parties.flatMap(({ part }) => part ?? [])
    const watched = JSON.stringify(parts)
    if (watched === this.#watched) return
    this.#watched = watched
    this.#options.onWatch(parts)
  }

  /** Looks again in half a second, or when the silence of one of them has lasted long enough. */
  #watch(): void {
    const held = [this.#light, this.#waiting].filter((one) => one !== null)
    if (this.#stopWatch !== null || held.length === 0) return
    const longest = Math.max(...held.map((one) => this.#silenceOf(one)))
    this.#stopWatch = this.#options.after(Math.max(0, Math.min(LOOK_SECONDS, GONE_SECONDS - longest)), () => {
      this.#stopWatch = null
      // The sum of many waits may be a trifle short.
      const isGone = (one: Light | Waiting | null): boolean => one !== null && this.#silenceOf(one) >= GONE_SECONDS - 0.001
      if (isGone(this.#waiting)) this.#loseWaiting()
      if (isGone(this.#light)) this.#loseLight()
      if (this.#waiting !== null) this.#followQuestion(this.#waiting)
      void this.#lookInFront()
      this.#watch()
    })
  }

  /** Seconds since it was heard, or in tmux since it was seen, if that is longer (REMOTE-44). */
  #silenceOf(one: Light | Waiting): number {
    const heard = 'wire' in one ? one.wire.silence : this.#options.now() - one.heardAt
    return Math.max(heard, one.party.pane?.goneFor ?? 0)
  }

  async #lookInFront(): Promise<void> {
    const held = this.#light ?? this.#waiting
    if (this.#isLooking || held === null) return
    this.#isLooking = true
    // When nobody can tell, the next look will.
    const { program } = held.party
    const front = await this.#options.inFront().catch(() => program)
    this.#isLooking = false
    for (const [one, lose] of [[this.#waiting, () => { this.#loseWaiting() }], [this.#light, () => { this.#loseLight() }]] as const) {
      if (one !== null && isSameProgram(one.party.program, program) && !isSameProgram(front, program)) lose()
    }
    // A tmux that has ended does not come back, as a program may that was stopped.
    this.#lost = this.#lost.filter((party) => party.program.isTmux !== true || isSameProgram(front, party.program))
    this.#watchParts()
  }
}
