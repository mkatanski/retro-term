import { MONITOR_KEYS, type ApiAnswer, type ApiCall, type ApiNotice, type ApiRequest, type ApiResult, type MonitorKey, type MonitorState, type ScenePlace, type ScreenPart } from '@shared/api'
import type { Settings } from '@shared/settings'
import type { KeyClaim } from '../contracts/buttons'
import type { LedState } from '../contracts/signal'
import type { ScreenKind } from '../contracts/test-api'
import type { EffectsDirector } from '../effects'
import type { CellArea, Region, Stage } from '../scene'
import { createChannelDesk, type ChannelDesk } from './channel-desk'
import { createClaimsPace } from './claims-pace'
import { createClients } from './clients'
import { createIdlePlace } from './idle-place'
import { createHeldLamps } from './lamps'
import { createOsdText } from './osd-text'
import type { PlacedScene } from './scene-book'
import { createSounds, type Voices } from './sounds'
import { layOver, valuesOf } from './values'

/** What programs may know of a channel. */
export interface ProgramChannel {
  readonly number: number
  readonly cols: number
  readonly rows: number
}

export interface ProgramsOptions {
  readonly now: () => number
  readonly wake: () => void
  /** The channel of a shell, by PtySession.id; null once it is gone. */
  readonly channel: (session: string) => ProgramChannel | null
  /** Where a part of the terminal of a shell is, as it is drawn now (REMOTE-42); null while nobody can tell. */
  readonly frameOf: (session: string, part: ScreenPart) => CellArea | null
  /** The shell of the channel on the tube; null while it has none. */
  readonly tuned: () => string | null
  /** The settings of the user, without what programs hold. */
  readonly user: () => Settings
  /** Of the terminal, in CSS px. */
  readonly cell: () => MonitorState['cell']
  readonly reducedMotion: () => boolean
  readonly screen: () => ScreenKind
  /** The idle screen: whether it could be shown now, and what shows and ends it. */
  readonly idle: { readonly mayCover: () => boolean; readonly cover: () => void; readonly uncover: () => void }
  readonly director: Pick<EffectsDirector, 'play' | 'mayChange'>
  /** Switches the coil on; false while it is still hot. */
  readonly degauss: (t: number) => boolean
  readonly voices: Voices
  /** See Osd.offer. */
  readonly offerOsd: (label: string, value: number | string, t: number) => boolean
  /** See ButtonBoard.setClaims. */
  readonly setClaims: (claims: ReadonlyMap<number, KeyClaim>) => void
  readonly tell: (notice: ApiNotice) => void
  readonly createStage: () => Stage
}

/** The programs that work the monitor (4.27, 4.28): carries out what they ask for, and lets them know what happens. */
export interface Programs {
  /** Always answers, whatever is asked. */
  readonly request: (request: ApiRequest) => ApiAnswer
  /** This client has left. */
  readonly gone: (client: number) => void
  /** The settings that count now: those of the user with what is held in the channel on the tube. */
  over(user: Settings, t: number): Settings
  /** Instead of the load of the machine; null while nobody holds it. */
  load(t: number): number | null
  /** The user has changed these settings. */
  takeBack(keys: readonly (keyof Settings)[], t: number): void
  leds(leds: LedState, t: number): LedState
  /** Another channel is on the tube, or another screen. */
  switched(): void
  screenChanged(previous: ScreenKind, t: number): void
  /** The scenes of the channel on the tube; null for none. */
  stage(place: ScenePlace): Stage | null
  /** Where the scenes of a client have to stay, as the terminal on the tube is drawn now. */
  readonly regionOf: (client: number) => Region
  /** What opaque scenes hide of the terminal on the tube, as of the last frame of its stage. */
  readonly covered: readonly CellArea[]
  /** Call once a frame, after the settings that count have been applied: does what had to wait and tells the clients. */
  look(t: number): void
  /** When to look again if nothing happens; Infinity for never. */
  nextChange(t: number): number
  /** For tests: of the channel on the tube. */
  readonly scenes: readonly PlacedScene[]
  readonly held: readonly MonitorKey[]
}

type Outcome = { readonly result: ApiResult } | { readonly refusal: string }
const DONE: Outcome = { result: null }
const NO_CLAIMS: ReadonlyMap<number, KeyClaim> = new Map()

const orRefuse = (problem: string | null): Outcome => (problem === null ? DONE : { refusal: problem })

export function createPrograms(options: ProgramsOptions): Programs {
  const { now, wake, channel, frameOf, tuned, user, cell, reducedMotion, screen, idle, director, degauss, voices, offerOsd, setClaims, tell, createStage } = options
  const desks = new Map<string, ChannelDesk>()
  const clients = createClients(tell)
  const lamps = createHeldLamps()
  const osd = createOsdText(offerOsd)
  const sound = createSounds(voices)
  const idlePlace = createIdlePlace({ shown: screen, mayChange: director.mayChange, ...idle })
  const claims = createClaimsPace(setClaims)

  const deskOf = (session: string): ChannelDesk => {
    const known = desks.get(session)
    if (known !== undefined) return known
    const desk = createChannelDesk({
      createStage,
      onKey: (client, key, action) => { tell({ client, event: { name: 'key', key, action } }) },
    })
    desks.set(session, desk)
    return desk
  }

  /** Of the channel on the tube. */
  const front = (): ChannelDesk | null => desks.get(tuned() ?? '') ?? null
  /** The settings and the boot log are the monitor's own: what programs hold does not count there (API-05). */
  const isCovered = (): boolean => screen() === 'settings' || screen() === 'boot'
  const isFree = (session: string): boolean => session === tuned() && !isCovered()

  const stateOf = (session: string, t: number): MonitorState | null => {
    const where = channel(session)
    if (where === null) return null
    const held = desks.get(session)?.values.at(t) ?? {}
    const shown = session === tuned()
    return {
      channel: where.number, shown, cols: where.cols, rows: where.rows, cell: cell(),
      idle: shown && screen() === 'radar', reducedMotion: reducedMotion(), sound: user().sound,
      values: valuesOf(layOver(user(), held), held.load ?? null),
    }
  }

  const gone = (client: number): void => {
    const session = clients.sessionOf(client)
    if (session !== null) desks.get(session)?.release(client)
    clients.forget(client)
  }

  const play = (session: string, call: Extract<ApiCall, { method: 'effect.play' | 'sound.play' }>, t: number): boolean => {
    if (!isFree(session)) return false
    if (call.method === 'effect.play') return call.effect === 'degauss' ? degauss(t) : director.play(call.effect, t)
    // The user decides whether there is any sound (API-06).
    const { sound: isOn, keyClicks } = user()
    return isOn && (call.sound !== 'click' || keyClicks) && sound(call.sound, t)
  }

  const carryOut = (client: number, session: string, call: ApiCall, t: number): Outcome => {
    const desk = deskOf(session)
    switch (call.method) {
      case 'hello':
      case 'monitor.get': {
        if (call.method === 'hello' && call.part !== null) clients.confine(client, call.part)
        const state = stateOf(session, t)
        return { result: state === null ? null : clients.told(client, session, state) }
      }
      case 'monitor.set': {
        desk.values.set(client, call.values)
        const values = stateOf(session, t)?.values
        if (values !== undefined) clients.knows(client, MONITOR_KEYS.filter((key) => call.values[key] !== undefined), values)
        return DONE
      }
      case 'effect.play':
      case 'sound.play':
        return { result: { played: play(session, call, t) } }
      case 'lamps.set':
        desk.lamps.set(client, call.lamps)
        return DONE
      case 'keys.set':
        desk.keys.set(client, call.keys)
        return DONE
      case 'osd.show':
        if (isFree(session)) osd.show(call.label, call.value)
        return DONE
      case 'scene.show':
        return orRefuse(desk.scenes.show(client, call.scene, t))
      case 'scene.update':
        return orRefuse(desk.scenes.update(client, call.update, t))
      case 'scene.remove':
        desk.scenes.remove(client, call.id)
        return DONE
      case 'part.set':
        clients.confine(client, call.part)
        return DONE
      case 'idle.set':
        return session === tuned() ? orRefuse(idlePlace.set(call.on, t)) : { refusal: 'Another channel is on the tube' }
      case 'release':
        desk.release(client)
        return DONE
    }
  }

  const attempt = ({ client, session, call }: ApiRequest): Outcome => {
    const t = now()
    if (!user().api) return { refusal: 'Programs are switched off in the settings' }
    const state = stateOf(session, t)
    if (state === null) return { refusal: 'The channel of this program is closed' }
    if (clients.sessionOf(client) !== session) {
      gone(client)
      if (clients.isFull) return { refusal: 'Too many programs work the monitor' }
      clients.told(client, session, state)
    }
    return carryOut(client, session, call, t)
  }

  /** The keys, the message and the wish for the idle screen belong to what was on the tube before. */
  const letGo = (): void => {
    const desk = isCovered() ? null : front()
    for (const other of desks.values()) if (other !== desk) other.keys.letGo()
    osd.drop()
    idlePlace.drop()
    claims.set(desk?.keys.claims ?? NO_CLAIMS)
  }

  return {
    request(request) {
      try {
        const outcome = attempt(request)
        wake()
        return { ticket: request.ticket, ...outcome }
      } catch (error) {
        console.warn('A program asked for something that went wrong', error)
        return { ticket: request.ticket, refusal: 'The monitor could not do this' }
      }
    },
    gone(client) {
      gone(client)
      wake()
    },
    over(settings, t) {
      const held = front()?.values.at(t) ?? {}
      if (!isCovered()) return layOver(settings, held)
      // Nobody sees the size of the text there, and the program would have to draw everything anew twice.
      return layOver(settings, held.fontSize === undefined ? {} : { fontSize: held.fontSize })
    },
    load: (t) => (isCovered() ? null : front()?.values.at(t).load ?? null),
    takeBack(keys, t) {
      const session = tuned()
      const taken = MONITOR_KEYS.filter((key) => keys.some((changed) => changed === key))
      // The first program of the channel may come a moment later, and has to wait like any other.
      if (session !== null && channel(session) !== null && taken.length > 0) deskOf(session).values.takeBack(taken, t)
    },
    leds: (leds, t) => lamps.over(leds, isCovered() ? {} : front()?.lights ?? {}, t),
    switched: letGo,
    screenChanged(previous, t) {
      idlePlace.screenChanged(previous, t)
      letGo()
    },
    stage: (place) => front()?.scenes.stage(place) ?? null,
    regionOf(client) {
      const [session, part] = [clients.sessionOf(client), clients.partOf(client)]
      return session === null || part === null ? 'everywhere' : frameOf(session, part) ?? 'nowhere'
    },
    get covered() {
      return front()?.scenes.stage('terminal')?.covered ?? []
    },
    look(t) {
      for (const client of clients.ids) if (!user().api || channel(clients.sessionOf(client) ?? '') === null) gone(client)
      for (const session of [...desks.keys()]) if (channel(session) === null) desks.delete(session)
      for (const [session, desk] of desks) desk.scenes.look(session === tuned() && screen() === 'terminal', t)
      osd.look(t)
      idlePlace.look(t)
      claims.offer(isCovered() ? NO_CLAIMS : front()?.keys.claims ?? NO_CLAIMS, t)
      clients.announce((session) => stateOf(session, t))
    },
    nextChange: (t) => Math.min(front()?.values.nextChange(t) ?? Number.POSITIVE_INFINITY, lamps.nextChange(t), osd.nextChange(t), idlePlace.nextChange(t), claims.nextChange(t)),
    get scenes() {
      return front()?.scenes.placed ?? []
    },
    get held() {
      const held = front()?.values.at(now()) ?? {}
      return MONITOR_KEYS.filter((key) => held[key] !== undefined)
    },
  }
}
