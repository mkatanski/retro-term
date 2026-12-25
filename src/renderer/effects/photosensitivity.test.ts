import { DEFAULT_SETTINGS, EFFECT_LEVELS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import type { SignalState } from '../contracts/signal'
import { createEffectsDirector, type EffectsDirector } from './director'

const FRAME = 1 / 120
const FRESH_TEXT_SECONDS = 0.15

type CoilLight = (signal: SignalState) => number

/**
 * What degauss.wgsl does to a lit place: the light dips, and arms of light and shade turn over it, 1.4 of them a second,
 * until the field is nearly gone. `turn`: where in that cycle the place is.
 */
const swirl = (turn: number): CoilLight => ({ degauss, degaussAge }) =>
  -0.2 * degauss + 0.1 * Math.min(1, degauss / 0.12) * Math.cos(2 * Math.PI * (turn - 1.4 * degaussAge))

const COIL_LIGHTS: readonly (readonly [string, CoilLight])[] = [
  ['that darkens', ({ degauss }) => -0.25 * degauss],
  ['that brightens', ({ degauss }) => 0.25 * degauss],
]
/** Not with reduced motion or effects off, where nothing turns. */
const SWIRLS = Array.from({ length: 10 }, (_unused, tenth) => [`that swirls, ${tenth} tenths of a turn on`, swirl(tenth / 10)] as const)

interface Sample {
  readonly t: number
  readonly light: number
}

/**
 * Light of the whole picture as a share of the most the tube can give, at its worst: whatever only moves the picture
 * or snows on it counts as if it came on top.
 */
const lightOf = (signal: SignalState, freshText: number, coilLight: CoilLight): number =>
  0.5 * signal.power * signal.flicker * (1 - 0.03 * signal.load) +
  coilLight(signal) +
  0.45 * signal.flash +
  0.4 * signal.glitch +
  0.6 * signal.noise +
  0.5 * signal.roll +
  0.3 * freshText

/** Changes of direction, each by at least `step`. WCAG 2.3.1 counts from 0.1 on. */
function swings(trace: readonly Sample[], step = 0.05): number[] {
  const times: number[] = []
  let extreme = trace[0]?.light ?? 0
  let direction = 0
  for (const { t, light } of trace) {
    if (direction !== 0 && (light - extreme) * direction >= 0) extreme = light
    else if (Math.abs(light - extreme) >= step) {
      direction = Math.sign(light - extreme)
      extreme = light
      times.push(t)
    }
  }
  return times
}

/** A flash is a pair of opposing changes. */
const mostFlashesPerSecond = (trace: readonly Sample[]): number => {
  const times = swings(trace)
  return Math.max(0, ...times.map((time) => Math.floor(times.filter((other) => other >= time && other <= time + 1).length / 2)))
}

type Torment = (director: EffectsDirector, t: number, frame: number) => void

const every = (frames: number, act: (director: EffectsDirector, t: number, frame: number) => void): Torment =>
  (director, t, frame) => { if (frame % frames === 0) act(director, t, frame) }

const TORMENTS = {
  'channels ten times a second': every(12, (director, t, frame) => { director.channelShown(t, frame % 24 === 0) }),
  'degauss at every chance': every(1, (director, t) => { director.degauss(t) }),
  'a bell that never stops': every(1, (director, t) => { director.bell(t) }),
  'failing commands': every(7, (director, t) => { director.commandFinished(t, 1) }),
  'settings opened and closed': every(9, (director, t) => { director.screenChanged(t) }),
  'phosphor switch turned': every(11, (director, t) => { director.phosphorChanged(t) }),
  'a program that plays effects (API-04)': every(5, (director, t, frame) => { director.play((['flash', 'glitch', 'roll'] as const)[(frame / 5) % 3] ?? 'flash', t) }),
  'load jumping up and down': every(30, (director, _t, frame) => { director.setLoad(frame % 60 === 0 ? 1 : 0) }),
} as const satisfies Record<string, Torment>

interface Run {
  readonly torments: readonly Torment[]
  readonly coilLight: CoilLight
  /** Which of them comes first: that must not make a difference. */
  readonly from?: number
  readonly seconds?: number
}

function torment(settings: Settings, reducedMotion: boolean, { torments, coilLight, from = 0, seconds = 12 }: Run): Sample[] {
  let draw = 0
  const director = createEffectsDirector({ reducedMotion: () => reducedMotion, random: () => (draw++ * 0.618) % 1 })
  director.powerOn(0)
  director.signal(5, settings)
  let freshSince = Number.NEGATIVE_INFINITY
  return Array.from({ length: Math.round(seconds / FRAME) }, (_unused, frame) => {
    const t = 10 + frame * FRAME
    torments.forEach((_act, index) => { torments[(index + from) % torments.length]?.(director, t, frame) })
    if (director.mayTextFlash(t)) freshSince = t
    const freshText = Math.max(0, 1 - (t - freshSince) / FRESH_TEXT_SECONDS) ** 2
    return { t, light: lightOf(director.signal(t, settings), freshText, coilLight) }
  })
}

const at = (effects: Settings['effects']): Settings => ({ ...DEFAULT_SETTINGS, effects })
const CONDITIONS = [
  ...EFFECT_LEVELS.map((level) => [level, at(level), false] as const),
  ['full with reduced motion', at('full'), true] as const,
]
const ALL: readonly Torment[] = Object.values(TORMENTS)

describe('never more than three flashes a second (NFR-08)', () => {
  it('would notice a tube that flashes four times a second', () => {
    const trace = Array.from({ length: 480 }, (_unused, frame) => ({ t: frame * FRAME, light: 0.5 + 0.1 * Math.sin(frame * FRAME * 8 * Math.PI) }))
    expect(mostFlashesPerSecond(trace)).toBe(4)
  })

  describe.each(CONDITIONS)('%s', (_name, settings, reducedMotion) => {
    const moves = !reducedMotion && settings.effects !== 'off'
    const coilLights = moves ? [...COIL_LIGHTS, ...SWIRLS] : COIL_LIGHTS

    it.each(coilLights)('with everything at once and a coil %s', (_coil, coilLight) => {
      for (let from = 0; from < ALL.length; from += 1) {
        const flashes = mostFlashesPerSecond(torment(settings, reducedMotion, { torments: ALL, coilLight, from }))
        expect(flashes).toBeGreaterThan(0)
        expect(flashes).toBeLessThanOrEqual(3)
      }
    })

    it.each(coilLights)('at whatever moment between two bells it is switched on, with a coil %s', (_coil, coilLight) => {
      for (let pressed = 120; pressed < 250; pressed += 1) {
        const once: Torment = (director, t, frame) => { if (frame === pressed) director.degauss(t) }
        const torments = [TORMENTS['a bell that never stops'], once]
        expect(mostFlashesPerSecond(torment(settings, reducedMotion, { torments, coilLight, seconds: 4 }))).toBeLessThanOrEqual(3)
      }
    })

    it.each(Object.entries(TORMENTS))('with %s', (_torment, act) => {
      for (const [, coilLight] of coilLights) {
        expect(mostFlashesPerSecond(torment(settings, reducedMotion, { torments: [act], coilLight }))).toBeLessThanOrEqual(3)
      }
    })
  })
})
