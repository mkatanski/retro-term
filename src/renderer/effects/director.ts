import type { EffectLevel, Settings } from '@shared/settings'
import { STEADY_SIGNAL, type LedState, type SignalState } from '../contracts/signal'
import { createActivityLamp } from './activity-lamp'
import {
  COLLAPSE_SECONDS,
  FADE_SECONDS,
  FLASH_SECONDS,
  GLITCH_SECONDS,
  WARM_UP_SECONDS,
  WOBBLE_SECONDS,
  clamp01,
  collapseAt,
  collapsePower,
  flashAt,
  glitchAt,
  warmUpPower,
  warmUpRoll,
  warmUpSurge,
  wobbleAt,
} from './envelopes'
import { createFlashGate } from './flash-gate'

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
  signal(t: number, settings: Settings): SignalState
  leds(t: number): LedState
  /** True while something time-based is in progress; flicker does not count. */
  isAnimating(t: number): boolean
  /** Failure glitches and bell flashes started so far. */
  stats(): { readonly glitches: number; readonly flashes: number }
}

/** Ctrl+C and Ctrl+Z are the user's own doing: fault lamp, but no glitch (FX-03). */
const QUIET_EXIT_CODES: readonly number[] = [130, 146]

const FLASH_PEAK: Readonly<Record<EffectLevel, number>> = { off: 0.15, subtle: 0.25, full: 0.35 }
const GENTLE_FLASH_PEAK = 0.15
/** Half of the 3 % peak-to-peak change CRT-07 allows, with a margin. */
const FLICKER_DEPTH = 0.012
const GLITCH_NOISE = 0.25

type Supply =
  | { readonly kind: 'off' }
  | { readonly kind: 'on'; readonly since: number }
  | { readonly kind: 'dying'; readonly since: number; readonly from: number }

export function createEffectsDirector({ reducedMotion, random }: EffectsDirectorOptions): EffectsDirector {
  const gate = createFlashGate()
  const lamp = createActivityLamp()
  let supply: Supply = { kind: 'off' }
  /** As last seen by signal(); events that happen between frames are judged by it. */
  let level: EffectLevel = 'full'
  let glitchSince = Number.NEGATIVE_INFINITY
  let flashSince = Number.NEGATIVE_INFINITY
  let wobbleSince = Number.NEGATIVE_INFINITY
  let fault = false
  let glitches = 0
  let flashes = 0

  const plain = (): boolean => reducedMotion() || level === 'off'
  const lively = (): boolean => !reducedMotion() && level === 'full'
  const collapseSeconds = (): number => (plain() ? FADE_SECONDS : COLLAPSE_SECONDS)

  const isOff = (t: number): boolean =>
    supply.kind === 'off' || (supply.kind === 'dying' && t - supply.since >= collapseSeconds())

  const tubePower = (t: number): number => {
    if (supply.kind !== 'on') return 0
    const age = t - supply.since
    return plain() ? clamp01(age / FADE_SECONDS) : warmUpPower(age)
  }

  const dying = (age: number, from: number): SignalState => {
    if (plain()) return { ...STEADY_SIGNAL, power: from * clamp01(1 - age / FADE_SECONDS) }
    return { ...STEADY_SIGNAL, power: from * collapsePower(age), collapse: collapseAt(age) }
  }

  const alive = (t: number, since: number): SignalState => {
    const age = t - since
    const warming = !plain() && age < WARM_UP_SECONDS
    const glitch = lively() ? glitchAt(t - glitchSince) : 0
    const flicker = lively() ? 1 + (random() * 2 - 1) * FLICKER_DEPTH : 1
    const peak = reducedMotion() ? GENTLE_FLASH_PEAK : FLASH_PEAK[level]
    return {
      ...STEADY_SIGNAL,
      power: tubePower(t),
      glitch: Math.max(glitch, lively() ? wobbleAt(t - wobbleSince) : 0),
      noise: glitch * GLITCH_NOISE,
      roll: warming && lively() ? warmUpRoll(age) : 0,
      flash: peak * flashAt(t - flashSince),
      flicker: warming ? flicker * warmUpSurge(age) : flicker,
    }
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
      glitchSince = t
      glitches += 1
    },
    bell(t) {
      if (supply.kind !== 'on' || !gate.allow(t)) return
      flashSince = t
      flashes += 1
    },
    mayTextFlash: (t) => supply.kind === 'on' && !plain() && gate.allowText(t),
    activity(t, chars) {
      if (chars > 0) lamp.pulse(t)
    },
    phosphorChanged(t) {
      wobbleSince = t
    },
    signal(t, settings) {
      level = settings.effects
      if (supply.kind === 'on') return alive(t, supply.since)
      if (supply.kind === 'dying' && !isOff(t)) return dying(t - supply.since, supply.from)
      const collapsed = supply.kind === 'dying' && !plain()
      return { ...STEADY_SIGNAL, power: 0, collapse: collapsed ? 1 : 0 }
    },
    leds(t) {
      if (supply.kind !== 'on') return { power: 0, activity: 0, fault: 0 }
      return { power: 1, activity: lamp.level(t), fault: fault ? 1 : 0 }
    },
    isAnimating(t) {
      if (supply.kind === 'dying') return !isOff(t)
      if (supply.kind === 'off') return false
      return (
        within(t, supply.since, WARM_UP_SECONDS) ||
        within(t, glitchSince, GLITCH_SECONDS) ||
        within(t, flashSince, FLASH_SECONDS) ||
        within(t, wobbleSince, WOBBLE_SECONDS) ||
        lamp.level(t) > 0
      )
    },
    stats: () => ({ glitches, flashes }),
  }
}
