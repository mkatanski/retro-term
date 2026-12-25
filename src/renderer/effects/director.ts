import type { ApiEffect } from '@shared/api'
import type { EffectLevel, Settings } from '@shared/settings'
import { STEADY_SIGNAL, type LedState, type SignalState } from '../contracts/signal'
import { createActivityLamp } from './activity-lamp'
import { createCoil } from './coil'
import {
  COLLAPSE_SECONDS,
  DEGAUSS_SECONDS,
  FADE_SECONDS,
  FLASH_SECONDS,
  GLITCH_SECONDS,
  ROLL_SECONDS,
  SCREEN_CHANGE_SECONDS,
  SYNC_LOSS_SECONDS,
  WARM_UP_SECONDS,
  WOBBLE_SECONDS,
  clamp01,
  collapseAt,
  collapsePower,
  degaussAt,
  dipAt,
  flashAt,
  glitchAt,
  lampDipAt,
  rollAt,
  syncLossAt,
  warmUpPower,
  warmUpRoll,
  warmUpSurge,
  wobbleAt,
} from './envelopes'
import { createFlashGate } from './flash-gate'
import { createLoadLag } from './load-lag'

export interface EffectsDirectorOptions {
  readonly reducedMotion: () => boolean
  /** 0..1, like Math.random. */
  readonly random: () => number
}

export interface EffectsDirector {
  powerOn(t: number): void
  /** The collapse is over once isOff(t). */
  powerOff(t: number): void
  isOff(t: number): boolean
  commandStarted(t: number): void
  commandFinished(t: number, exitCode: number): void
  bell(t: number): void
  /** Whether a large piece of fresh text may flash now; a yes uses up part of the budget (NFR-08). */
  readonly mayTextFlash: (t: number) => boolean
  activity(t: number, chars: number): void
  phosphorChanged(t: number): void
  /** Switches the coil on; false while it is still hot from the last time (TUBE-03). */
  degauss(t: number): boolean
  /** Another channel is on the screen. `fault`: its last command failed. */
  channelShown(t: number, fault: boolean): void
  /** The settings were opened or closed. */
  screenChanged(t: number): void
  /** What a program asks for. False when there is no room for it, or when the user does not want it. */
  play(effect: Exclude<ApiEffect, 'degauss'>, t: number): boolean
  /**
   * Whether a program may change the whole picture now; a yes uses up part of the budget (NFR-08). A change that spreads
   * needs one place only: `since` is when it was last allowed to.
   */
  readonly mayChange: (t: number, since?: number) => boolean
  /** Load of the machine, 0..1, or null for no reaction to it. */
  setLoad(load: number | null): void
  /** How many channels are calling. */
  calls(count: number): void
  signal(t: number, settings: Settings): SignalState
  leds(t: number): LedState
  /** True while something time-based is in progress; flicker and the slow pull of the load do not count. */
  isAnimating(t: number): boolean
  /** When the load moves the picture next, for a screen on which nothing else moves; Infinity for never. */
  nextChange(t: number): number
  /** Glitches, flashes and degaussings started so far. */
  stats(): { readonly glitches: number; readonly flashes: number; readonly degausses: number }
}

/** Ctrl+C and Ctrl+Z are the user's own doing: fault lamp, but no glitch (FX-03). */
const QUIET_EXIT_CODES: readonly number[] = [130, 146]

const FLASH_PEAK: Readonly<Record<EffectLevel, number>> = { off: 0.15, subtle: 0.25, full: 0.35 }
const GENTLE_FLASH_PEAK = 0.15
/** Half of the 3 % peak-to-peak change CRT-07 allows, with a margin. */
const FLICKER_DEPTH = 0.012
const GLITCH_NOISE = 0.25
/** How far the picture slips, tears and snows when the sync is lost. */
const LOST_ROLL = 0.4
const LOST_TEAR = 0.3
const LOST_NOISE = 0.5
/** A change of the screen, compared with a change of the channel. */
const SCREEN_CHANGE = 0.4
/** `subtle` keeps this much of all noise, and nothing rolls or tears. */
const SUBTLE_NOISE = 0.3
/** Light the picture loses when degaussing must not move it, and lamps whenever the coil is switched on. */
const DIP_DEPTH = 0.3
const LAMP_DIP_DEPTH = 0.45

interface SyncLoss {
  readonly since: number
  readonly seconds: number
  readonly strength: number
}

const IN_SYNC: SyncLoss = { since: Number.NEGATIVE_INFINITY, seconds: SYNC_LOSS_SECONDS, strength: 0 }

type Supply =
  | { readonly kind: 'off' }
  | { readonly kind: 'on'; readonly since: number }
  | { readonly kind: 'dying'; readonly since: number; readonly from: number }

export function createEffectsDirector({ reducedMotion, random }: EffectsDirectorOptions): EffectsDirector {
  const gate = createFlashGate()
  const lamp = createActivityLamp()
  const coil = createCoil(gate)
  const load = createLoadLag()
  let supply: Supply = { kind: 'off' }
  /** As last seen by signal(); events that happen between frames are judged by it. */
  let level: EffectLevel = 'full'
  let feelsLoad = false
  let glitchSince = Number.NEGATIVE_INFINITY
  let flashSince = Number.NEGATIVE_INFINITY
  let wobbleSince = Number.NEGATIVE_INFINITY
  let rollSince = Number.NEGATIVE_INFINITY
  let sync = IN_SYNC
  let fault = false
  let calling = false
  let glitches = 0
  let flashes = 0
  let degausses = 0

  const plain = (): boolean => reducedMotion() || level === 'off'
  const lively = (): boolean => !reducedMotion() && level === 'full'
  const collapseSeconds = (): number => (plain() ? FADE_SECONDS : COLLAPSE_SECONDS)
  const onlyDips = (): boolean => coil.isStill || plain()
  const coilSeconds = (): number => (onlyDips() ? FADE_SECONDS : DEGAUSS_SECONDS)

  const isOff = (t: number): boolean =>
    supply.kind === 'off' || (supply.kind === 'dying' && t - supply.since >= collapseSeconds())

  const tubePower = (t: number): number => {
    if (supply.kind !== 'on') return 0
    const age = t - supply.since
    return plain() ? clamp01(age / FADE_SECONDS) : warmUpPower(age)
  }

  const pull = (t: number): number => (feelsLoad ? load.level(t) : 0)

  const dying = (age: number, from: number): SignalState => {
    if (plain()) return { ...STEADY_SIGNAL, power: from * clamp01(1 - age / FADE_SECONDS) }
    return { ...STEADY_SIGNAL, power: from * collapsePower(age), collapse: collapseAt(age) }
  }

  const alive = (t: number, since: number): SignalState => {
    const age = t - since
    const warming = !plain() && age < WARM_UP_SECONDS
    const tear = lively() ? glitchAt(t - glitchSince) : 0
    const flicker = lively() ? 1 + (random() * 2 - 1) * FLICKER_DEPTH : 1
    const lost = plain() ? 0 : sync.strength * syncLossAt(t - sync.since, sync.seconds)
    const coilAge = coil.age(t)
    const degauss = degaussAt(coilAge, coilSeconds())
    const dip = onlyDips() ? 1 - DIP_DEPTH * dipAt(coilAge) : 1
    const peak = reducedMotion() ? GENTLE_FLASH_PEAK : FLASH_PEAK[level]
    return {
      ...STEADY_SIGNAL,
      power: tubePower(t),
      glitch: lively() ? Math.max(tear, wobbleAt(t - wobbleSince), LOST_TEAR * lost) : 0,
      noise: Math.max(tear * GLITCH_NOISE, LOST_NOISE * lost * (lively() ? 1 : SUBTLE_NOISE)),
      roll: lively() ? (warming ? warmUpRoll(age) : Math.max(LOST_ROLL * lost, rollAt(t - rollSince))) : 0,
      flash: peak * flashAt(t - flashSince),
      flicker: (warming ? flicker * warmUpSurge(age) : flicker) * dip,
      degauss,
      degaussAge: degauss > 0 ? coilAge : 0,
      load: pull(t),
    }
  }

  const loseSync = (t: number, seconds: number, strength: number): void => {
    if (supply.kind === 'on' && !plain() && gate.allowShow(t)) sync = { since: t, seconds, strength }
  }

  const mayChange = (t: number, since?: number): boolean => supply.kind === 'on' && (since === undefined ? gate.allowShow(t) : gate.goesOn(since, t))

  const glitch = (t: number): void => {
    glitchSince = t
    glitches += 1
  }
  const flash = (t: number): void => {
    flashSince = t
    flashes += 1
  }

  const within = (t: number, since: number, seconds: number): boolean => t >= since && t - since < seconds

  return {
    powerOn(t) {
      supply = { kind: 'on', since: t }
    },
    powerOff(t) {
      if (supply.kind === 'on') supply = { kind: 'dying', since: t, from: tubePower(t) }
    },
    isOff,
    commandStarted() {
      fault = false
    },
    commandFinished(t, exitCode) {
      fault = exitCode !== 0
      if (!fault || QUIET_EXIT_CODES.includes(exitCode) || supply.kind !== 'on' || !lively() || !gate.allow(t)) return
      glitch(t)
    },
    bell(t) {
      if (supply.kind === 'on' && gate.allow(t)) flash(t)
    },
    mayTextFlash: (t) => supply.kind === 'on' && !plain() && gate.allowText(t),
    activity(t, chars) {
      if (chars > 0) lamp.pulse(t)
    },
    phosphorChanged(t) {
      if (supply.kind === 'on' && lively() && gate.allowShow(t)) wobbleSince = t
    },
    degauss(t) {
      if (supply.kind !== 'on' || !coil.switchOn(t, plain())) return false
      degausses += 1
      return true
    },
    channelShown(t, failed) {
      fault = failed
      loseSync(t, SYNC_LOSS_SECONDS, 1)
    },
    screenChanged(t) {
      loseSync(t, SCREEN_CHANGE_SECONDS, SCREEN_CHANGE)
    },
    play(effect, t) {
      if ((effect !== 'flash' && !lively()) || !mayChange(t)) return false
      switch (effect) {
        case 'glitch': glitch(t); break
        case 'flash': flash(t); break
        case 'roll': rollSince = t; break
      }
      return true
    },
    mayChange,
    setLoad(value) {
      load.set(value ?? 0)
      if (value === null) load.reset()
    },
    calls(count) {
      calling = count > 0
    },
    signal(t, settings) {
      level = settings.effects
      feelsLoad = settings.loadReaction && !plain()
      if (!feelsLoad) load.reset()
      if (supply.kind === 'on') return alive(t, supply.since)
      if (supply.kind === 'dying' && !isOff(t)) return { ...dying(t - supply.since, supply.from), load: pull(t) }
      const collapsed = supply.kind === 'dying' && !plain()
      return { ...STEADY_SIGNAL, power: 0, collapse: collapsed ? 1 : 0 }
    },
    leds(t) {
      if (supply.kind !== 'on') return { power: 0, activity: 0, fault: 0, call: 0 }
      const light = 1 - LAMP_DIP_DEPTH * (onlyDips() ? dipAt : lampDipAt)(coil.age(t))
      return { power: light, activity: light * lamp.level(t), fault: fault ? light : 0, call: calling ? light : 0 }
    },
    isAnimating(t) {
      if (supply.kind === 'dying') return !isOff(t)
      if (supply.kind === 'off') return false
      return (
        within(t, supply.since, WARM_UP_SECONDS) ||
        within(t, glitchSince, GLITCH_SECONDS) ||
        within(t, flashSince, FLASH_SECONDS) ||
        within(t, wobbleSince, WOBBLE_SECONDS) ||
        within(t, rollSince, ROLL_SECONDS) ||
        within(t, sync.since, sync.seconds) ||
        coil.age(t) < coilSeconds() ||
        lamp.level(t) > 0
      )
    },
    nextChange: (t) => (supply.kind === 'on' && feelsLoad ? load.nextChange(t) : Number.POSITIVE_INFINITY),
    stats: () => ({ glitches, flashes, degausses }),
  }
}
