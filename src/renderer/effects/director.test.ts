import { DEFAULT_SETTINGS, type EffectLevel, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { STEADY_SIGNAL, type SignalState } from '../contracts/signal'
import { createEffectsDirector } from './director'

const at = (effects: EffectLevel): Settings => ({ ...DEFAULT_SETTINGS, effects })
const FULL = at('full')
const SUBTLE = at('subtle')
const OFF = at('off')

const make = (reducedMotion = false, random = (): number => 0.5) =>
  createEffectsDirector({ reducedMotion: () => reducedMotion, random })

/** A director that has been running long enough to be steady. */
const running = (reducedMotion = false, settings = FULL) => {
  const director = make(reducedMotion)
  director.powerOn(0)
  director.signal(5, settings)
  return director
}

const sample = (director: ReturnType<typeof make>, from: number, to: number, settings = FULL): SignalState[] =>
  Array.from({ length: Math.round((to - from) * 200) + 1 }, (_unused, index) => director.signal(from + index / 200, settings))

describe('power on (FX-01)', () => {
  it('is dark before the power is on', () => {
    const director = make()
    expect(director.signal(0, FULL).power).toBe(0)
    expect(director.isOff(0)).toBe(true)
    expect(director.leds(0)).toEqual({ power: 0, activity: 0, fault: 0 })
  })

  it('warms up over about 1.2 s with a small overshoot and settles to the steady signal', () => {
    const director = make()
    director.powerOn(10)
    expect(director.signal(10, FULL).power).toBe(0)
    const middle = director.signal(10.4, FULL)
    expect(middle.power).toBeGreaterThan(0.2)
    expect(middle.power).toBeLessThan(1)
    const peak = Math.max(...sample(director, 10, 11.2).map((state) => state.power * state.flicker))
    expect(peak).toBeGreaterThan(1.02)
    expect(peak).toBeLessThan(1.1)
    expect(director.signal(11.3, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.isOff(10)).toBe(false)
    expect(director.leds(10).power).toBe(1)
  })

  it('rolls vertically for a short moment and keeps every value in range', () => {
    const director = make()
    director.powerOn(0)
    const states = sample(director, 0, 1.5)
    expect(states.some((state) => state.roll > 0.05)).toBe(true)
    for (const state of states) {
      expect(state.roll).toBeGreaterThanOrEqual(0)
      expect(state.roll).toBeLessThan(1)
      expect(state.power).toBeLessThanOrEqual(1)
      expect(state.collapse).toBe(0)
    }
    expect(director.signal(1, FULL).roll).toBe(0)
  })

  it('warms up without rolling in subtle', () => {
    const director = make()
    director.powerOn(0)
    const states = sample(director, 0, 1.2, SUBTLE)
    expect(states.every((state) => state.roll === 0)).toBe(true)
    expect(states.some((state) => state.power > 0.2 && state.power < 0.8)).toBe(true)
  })

  it.each([
    ['reduced motion (FX-08)', true, FULL],
    ['effects off (FX-07)', false, OFF],
  ])('is a plain 150 ms fade with %s', (_name, reduced, settings) => {
    const director = make(reduced)
    director.powerOn(0)
    expect(director.signal(0.075, settings).power).toBeCloseTo(0.5)
    expect(director.signal(0.075, settings)).toMatchObject({ collapse: 0, roll: 0, flicker: 1 })
    expect(director.signal(0.15, settings)).toEqual(STEADY_SIGNAL)
  })
})

describe('power off (FX-05)', () => {
  it('collapses to a line, then a dot, within 0.7 s', () => {
    const director = running()
    director.powerOff(10)
    expect(director.signal(10, FULL).collapse).toBe(0)
    expect(director.signal(10.25, FULL).collapse).toBeCloseTo(0.5, 1)
    expect(director.signal(10.25, FULL).power).toBe(1)
    const late = director.signal(10.5, FULL)
    expect(late.collapse).toBeGreaterThan(0.9)
    expect(late.power).toBeLessThan(1)
    expect(director.isOff(10.5)).toBe(false)
    expect(director.isOff(10.61)).toBe(true)
    expect(director.signal(10.61, FULL)).toMatchObject({ power: 0, collapse: 1 })
    expect(director.leds(10.01)).toEqual({ power: 0, activity: 0, fault: 0 })
  })

  it('never gets brighter when the power goes during warm-up', () => {
    const director = make()
    director.powerOn(0)
    const before = director.signal(0.3, FULL).power
    director.powerOff(0.3)
    for (const state of sample(director, 0.3, 1)) expect(state.power).toBeLessThanOrEqual(before)
  })

  it('is a 150 ms fade with reduced motion', () => {
    const director = running(true)
    director.powerOff(10)
    expect(director.signal(10.075, FULL).power).toBeCloseTo(0.5)
    expect(director.signal(10.075, FULL)).toMatchObject({ collapse: 0, roll: 0, flicker: 1 })
    expect(director.isOff(10.14)).toBe(false)
    expect(director.isOff(10.16)).toBe(true)
  })
})

describe('failed command (FX-03, CTRL-05)', () => {
  it('glitches for about 0.35 s and lights the fault lamp', () => {
    const director = running()
    director.commandStarted(9)
    director.commandFinished(10, 1)
    expect(director.signal(10.02, FULL).glitch).toBeGreaterThan(0.7)
    expect(director.signal(10.02, FULL).noise).toBeGreaterThan(0)
    expect(director.signal(10.2, FULL).glitch).toBeGreaterThan(0)
    expect(director.signal(10.4, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.leds(20).fault).toBe(1)
    expect(director.stats().glitches).toBe(1)
  })

  it('does nothing on success', () => {
    const director = running()
    director.commandFinished(10, 0)
    expect(director.signal(10.02, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.leds(10).fault).toBe(0)
  })

  it.each([130, 146])('lights the lamp without a glitch for exit code %s', (code) => {
    const director = running()
    director.commandFinished(10, code)
    expect(director.signal(10.02, FULL).glitch).toBe(0)
    expect(director.leds(10.02).fault).toBe(1)
    expect(director.stats().glitches).toBe(0)
  })

  it('keeps the lamp lit until the next command starts or one succeeds', () => {
    const director = running()
    director.commandFinished(10, 2)
    director.commandStarted(30)
    expect(director.leds(30).fault).toBe(0)
    director.commandFinished(31, 2)
    director.commandFinished(32, 0)
    expect(director.leds(32).fault).toBe(0)
  })

  it.each([
    ['subtle', false, SUBTLE],
    ['off', false, OFF],
    ['reduced motion', true, FULL],
  ])('does not glitch in %s', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    director.commandFinished(10, 1)
    expect(director.signal(10.02, settings)).toEqual(STEADY_SIGNAL)
    expect(director.leds(10.02).fault).toBe(1)
    expect(director.stats().glitches).toBe(0)
  })
})

describe('bell (FX-04)', () => {
  it.each([
    ['full', false, FULL],
    ['subtle', false, SUBTLE],
    ['off', false, OFF],
    ['reduced motion', true, FULL],
  ])('flashes once, for at most 200 ms, in %s', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    director.bell(10)
    expect(director.signal(10.01, settings).flash).toBeGreaterThan(0.1)
    expect(director.signal(10.21, settings)).toMatchObject({ flash: 0 })
    expect(director.stats().flashes).toBe(1)
  })

  it('flashes gently with reduced motion or effects off', () => {
    for (const [reduced, settings] of [[true, FULL], [false, OFF]] as const) {
      const director = running(reduced, settings)
      director.bell(10)
      expect(director.signal(10, settings).flash).toBeLessThanOrEqual(0.2)
    }
  })

  it('stays within three flashes a second when a program rings in a loop (NFR-08)', () => {
    const director = running()
    const onsets: number[] = []
    let previous = 0
    for (let ms = 0; ms < 5000; ms += 5) {
      const t = 10 + ms / 1000
      director.bell(t)
      if (ms % 100 === 0) director.commandFinished(t, 1)
      const { flash, glitch } = director.signal(t, FULL)
      const level = Math.max(flash, glitch)
      if (level > previous + 0.1) onsets.push(t)
      previous = level
    }
    onsets.forEach((time) => expect(onsets.filter((other) => other >= time && other <= time + 1).length).toBeLessThanOrEqual(3))
    expect(onsets.length).toBeGreaterThan(5)
    expect(director.stats().flashes + director.stats().glitches).toBe(onsets.length)
  })

  it('lets large pieces of text flash once a second, and never spends the budget where they do not flash (NFR-08)', () => {
    const director = running()
    expect([10, 10.4, 11.1].map(director.mayTextFlash)).toEqual([true, false, true])
    expect(running(true).mayTextFlash(10)).toBe(false)
    expect(running(false, OFF).mayTextFlash(10)).toBe(false)
    expect(make().mayTextFlash(10)).toBe(false)
  })

  it('does not flash a dark tube', () => {
    const director = make()
    director.bell(1)
    expect(director.signal(1, FULL).flash).toBe(0)
  })
})

describe('flicker (CRT-07)', () => {
  it('changes luminance by at most 3 percent in full only', () => {
    let draw = 0
    const director = createEffectsDirector({ reducedMotion: () => false, random: () => (draw++ % 2 === 0 ? 0 : 0.999) })
    director.powerOn(0)
    const values = sample(director, 5, 6).map((state) => state.flicker)
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0)
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(0.03)
    expect(sample(director, 6, 7, SUBTLE).every((state) => state.flicker === 1)).toBe(true)
    expect(sample(director, 7, 8, OFF).every((state) => state.flicker === 1)).toBe(true)
  })
})

describe('phosphor change', () => {
  it('wobbles briefly like a degauss and settles', () => {
    const director = running()
    director.phosphorChanged(10)
    const states = sample(director, 10, 10.3)
    expect(Math.max(...states.map((state) => state.glitch))).toBeGreaterThan(0.1)
    expect(Math.max(...states.map((state) => state.glitch))).toBeLessThan(0.5)
    expect(director.signal(10.5, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.stats().glitches).toBe(0)
  })

  it('does not wobble with reduced motion', () => {
    const director = running(true)
    director.phosphorChanged(10)
    for (const state of sample(director, 10, 10.5)) expect(state).toEqual(STEADY_SIGNAL)
  })
})

describe('lamps and activity', () => {
  it('shows output on the activity lamp', () => {
    const director = running()
    director.activity(10, 0)
    expect(director.leds(10).activity).toBe(0)
    director.activity(10, 80)
    expect(director.leds(10).activity).toBe(1)
    expect(director.leds(10.5).activity).toBe(0)
  })

  it('says whether anything is still moving, so the app may stop drawing (NFR-03)', () => {
    const director = running()
    expect(director.isAnimating(10)).toBe(false)
    director.bell(10)
    expect(director.isAnimating(10.05)).toBe(true)
    expect(director.isAnimating(11)).toBe(false)
    director.activity(12, 1)
    expect(director.isAnimating(12.05)).toBe(true)
    expect(director.isAnimating(13)).toBe(false)
  })
})
