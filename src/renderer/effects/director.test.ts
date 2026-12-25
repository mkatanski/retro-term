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
    expect(director.leds(0)).toEqual({ power: 0, activity: 0, fault: 0, call: 0 })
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
    expect(director.leds(10.01)).toEqual({ power: 0, activity: 0, fault: 0, call: 0 })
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

  it('takes its place among the flashes like the rest (NFR-08)', () => {
    const director = running()
    director.bell(10)
    director.phosphorChanged(10.1)
    expect(director.signal(10.15, FULL).glitch).toBe(0)
    expect(director.signal(10.15, FULL).flash).toBeGreaterThan(0)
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

const PLAIN = [
  ['reduced motion', true, FULL],
  ['effects off', false, OFF],
] as const

describe('degauss (TUBE-03, TUBE-04)', () => {
  it('switches the field on at once and lets it die away in about 1.4 s', () => {
    const director = running()
    expect(director.degauss(10)).toBe(true)
    expect(director.signal(10, FULL)).toMatchObject({ degauss: 1, degaussAge: 0 })
    const middle = director.signal(10.5, FULL)
    expect(middle.degauss).toBeGreaterThan(0.2)
    expect(middle.degauss).toBeLessThan(0.8)
    expect(middle.degaussAge).toBeCloseTo(0.5)
    expect(director.isAnimating(11.3)).toBe(true)
    expect(director.signal(11.41, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.isAnimating(11.41)).toBe(false)
    expect(director.stats().degausses).toBe(1)
  })

  it('refuses while the coil is hot, for 3 s, and disturbs nothing by it', () => {
    const director = running()
    expect(director.degauss(10)).toBe(true)
    const before = director.signal(10.5, FULL)
    expect(director.degauss(10.5)).toBe(false)
    expect(director.signal(10.5, FULL)).toEqual(before)
    expect(director.degauss(12.99)).toBe(false)
    expect(director.stats().degausses).toBe(1)
    expect(director.degauss(13)).toBe(true)
    expect(director.stats().degausses).toBe(2)
  })

  it('pulls every lamp down for a moment, and none of them goes out', () => {
    const director = running()
    director.calls(1)
    director.channelShown(8, true)
    director.degauss(10)
    director.activity(10, 1)
    for (const level of Object.values(director.leds(10.05))) {
      expect(level).toBeGreaterThan(0.3)
      expect(level).toBeLessThan(0.75)
    }
    expect(director.leds(10.6)).toEqual({ power: 1, activity: 0, fault: 1, call: 1 })
  })

  it('swirls in subtle, too', () => {
    const director = running(false, SUBTLE)
    director.degauss(10)
    expect(director.signal(10.7, SUBTLE).degauss).toBeGreaterThan(0)
  })

  it.each(PLAIN)('is a dip of 150 ms without any movement with %s', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    expect(director.degauss(10)).toBe(true)
    const states = sample(director, 10, 10.15, settings)
    // The tube needs the field to know that its ghost is gone.
    expect(states[0]?.degauss).toBe(1)
    const lowest = Math.min(...states.map((state) => state.flicker))
    expect(lowest).toBeLessThan(0.8)
    expect(lowest).toBeGreaterThan(0.5)
    for (const state of states) expect(state).toMatchObject({ glitch: 0, roll: 0, noise: 0, flash: 0, power: 1 })
    expect(director.signal(10.16, settings)).toEqual(STEADY_SIGNAL)
    expect(director.isAnimating(10.16)).toBe(false)
    expect(director.leds(10.075).power).toBeLessThan(0.75)
    expect(director.leds(10.16).power).toBe(1)
    expect(director.degauss(12)).toBe(false)
  })

  it('waits for its turn when the bell has just used up the flashes of this second (NFR-08)', () => {
    const director = running()
    for (const t of [10, 10.36, 10.72]) director.bell(t)
    expect(director.stats().flashes).toBe(3)
    expect(director.degauss(10.75)).toBe(true)
    expect(director.stats().degausses).toBe(1)
    expect(director.signal(10.8, FULL).degauss).toBe(0)
    expect(director.isAnimating(10.95)).toBe(true)
    expect(director.signal(11.4, FULL).degauss).toBeGreaterThan(0.8)
  })

  it('leaves no room for other flashes while it swirls, for that has light and shade of its own (NFR-08)', () => {
    const director = running()
    director.degauss(10)
    for (const t of [10.4, 10.8]) {
      director.bell(t)
      director.commandFinished(t, 1)
      director.channelShown(t, true)
    }
    expect(director.stats()).toEqual({ glitches: 0, flashes: 0, degausses: 1 })
    expect(director.signal(10.81, FULL)).toMatchObject({ glitch: 0, roll: 0, flash: 0 })
    expect(director.leds(10.81).fault).toBeGreaterThan(0)
    director.bell(11.1)
    expect(director.stats().flashes).toBe(1)
  })

  it('is a single flash where it is only a dip, and the bell may follow (FX-04)', () => {
    const director = running(false, OFF)
    director.degauss(10)
    director.bell(10.4)
    expect(director.stats().flashes).toBe(1)
  })

  it('does not begin to swirl when the effects come on after the dip (TUBE-04, NFR-08)', () => {
    const director = running(false, OFF)
    director.degauss(10)
    director.signal(10.2, OFF)
    expect(director.signal(10.3, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.leds(10.3).power).toBe(1)
    expect(director.isAnimating(10.3)).toBe(false)
  })

  it('stops swirling at once when motion is no longer wanted (FX-08)', () => {
    let reduced = false
    const director = createEffectsDirector({ reducedMotion: () => reduced, random: () => 0.5 })
    director.powerOn(0)
    director.signal(5, FULL)
    director.degauss(10)
    expect(director.signal(10.3, FULL).degauss).toBeGreaterThan(0.5)
    reduced = true
    expect(director.signal(10.31, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.isAnimating(10.31)).toBe(false)
  })

  it('does nothing in a dark tube, and ends when the power goes', () => {
    const dark = make()
    expect(dark.degauss(1)).toBe(false)
    expect(dark.stats().degausses).toBe(0)
    const director = running()
    director.degauss(10)
    director.powerOff(10.1)
    expect(director.signal(10.2, FULL).degauss).toBe(0)
  })
})

describe('another channel (CHAN-04)', () => {
  it('loses sync for 0.2 s: roll and noise that settle', () => {
    const director = running()
    director.channelShown(10, false)
    const first = director.signal(10.01, FULL)
    expect(first.roll).toBeGreaterThan(0.2)
    expect(first.roll).toBeLessThan(0.6)
    expect(first.noise).toBeGreaterThan(0.2)
    expect(first.glitch).toBeGreaterThan(0.1)
    expect(director.signal(10.1, FULL).roll).toBeLessThan(first.roll)
    expect(director.isAnimating(10.15)).toBe(true)
    expect(director.signal(10.21, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.isAnimating(10.21)).toBe(false)
    expect(director.stats()).toEqual({ glitches: 0, flashes: 0, degausses: 0 })
  })

  it('only snows a little in subtle, where nothing rolls', () => {
    const director = running(false, SUBTLE)
    director.channelShown(10, false)
    const states = sample(director, 10, 10.2, SUBTLE)
    expect(states.every(({ roll, glitch }) => roll === 0 && glitch === 0)).toBe(true)
    expect(states[0]?.noise).toBeGreaterThan(0)
    expect(states[0]?.noise).toBeLessThan(0.25)
  })

  it.each(PLAIN)('just shows it with %s', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    director.channelShown(10, true)
    for (const state of sample(director, 10, 10.3, settings)) expect(state).toEqual(STEADY_SIGNAL)
    expect(director.isAnimating(10.01)).toBe(false)
    expect(director.leds(10).fault).toBe(1)
  })

  it('brings its own fault lamp with it (CHAN-03)', () => {
    const director = running()
    director.commandFinished(10, 1)
    director.channelShown(11, false)
    expect(director.leds(11).fault).toBe(0)
    director.channelShown(11.1, true)
    expect(director.leds(11.1).fault).toBe(1)
  })

  it('leaves a flash for the bell when somebody steps through all channels (NFR-08)', () => {
    const director = running()
    for (const t of [10, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8]) director.channelShown(t, false)
    director.bell(10.85)
    expect(director.stats().flashes).toBe(1)
  })
})

describe('settings opened or closed (CHAN-04, but shorter)', () => {
  it('loses sync for less time and less far than a channel', () => {
    const director = running()
    director.screenChanged(10)
    const first = director.signal(10, FULL)
    expect(first.roll).toBeGreaterThan(0)
    expect(first.noise).toBeGreaterThan(0)
    director.channelShown(20, false)
    const channel = director.signal(20, FULL)
    expect(first.roll).toBeLessThan(channel.roll)
    expect(first.noise).toBeLessThan(channel.noise)
    expect(director.signal(10.13, FULL)).toEqual(STEADY_SIGNAL)
  })

  it.each(PLAIN)('changes nothing with %s', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    director.screenChanged(10)
    expect(director.signal(10.01, settings)).toEqual(STEADY_SIGNAL)
  })

  it('leaves the fault lamp as it is', () => {
    const director = running()
    director.commandFinished(10, 1)
    director.screenChanged(11)
    expect(director.leds(11).fault).toBe(1)
  })
})

describe('load of the machine (LOAD-02, LOAD-04)', () => {
  const loaded = (director: ReturnType<typeof make>, settings: Settings): number[] => {
    director.signal(10, settings)
    director.setLoad(1)
    return sample(director, 10, 16, settings).map((state) => state.load)
  }

  it('follows with a lag of about 2 s, in full and subtle', () => {
    for (const settings of [FULL, SUBTLE]) {
      const loads = loaded(running(false, settings), settings)
      expect(loads[0]).toBe(0)
      expect(loads[200]).toBeLessThan(0.8)
      expect(loads[400]).toBeGreaterThan(0.85)
      expect(loads.at(-1)).toBe(1)
    }
  })

  it('is no reason to draw at full rate, but says when it moves next (NFR-03)', () => {
    const director = running()
    expect(director.nextChange(10)).toBe(Infinity)
    loaded(director, FULL)
    director.setLoad(0.2)
    expect(director.nextChange(16)).toBeLessThanOrEqual(16.1)
    expect(director.isAnimating(16)).toBe(false)
    sample(director, 16, 24)
    expect(director.nextChange(24)).toBe(Infinity)
  })

  it.each([
    ...PLAIN,
    ['the setting off', false, { ...FULL, loadReaction: false }],
  ] as const)('has no effect at all with %s', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    expect(new Set(loaded(director, settings))).toEqual(new Set([0]))
    expect(director.nextChange(16)).toBe(Infinity)
  })

  it('does not let the picture jump back to its size when the power goes', () => {
    const director = running()
    loaded(director, FULL)
    director.powerOff(16)
    expect(director.signal(16.01, FULL).load).toBeCloseTo(1)
  })

  it('is gone at once when the reaction is turned off, and creeps back afterwards', () => {
    const director = running()
    loaded(director, FULL)
    director.setLoad(null)
    expect(director.signal(16, FULL).load).toBe(0)
    director.setLoad(0.5)
    director.signal(17, FULL)
    expect(director.signal(17.1, FULL).load).toBeLessThan(0.2)
    expect(director.signal(24, FULL).load).toBeCloseTo(0.5)
  })
})

describe('load that has been ignored for a while (LOAD-04)', () => {
  it.each([
    ['the setting', { ...FULL, loadReaction: false }],
    ['the effects', OFF],
  ])('pulls again only little by little when %s come back on', (_name, without) => {
    const director = running()
    director.setLoad(1)
    sample(director, 10, 16)
    expect(director.signal(17, without).load).toBe(0)
    expect(director.signal(18, FULL).load).toBe(0)
    expect(director.signal(18.1, FULL).load).toBeLessThan(0.2)
    expect(director.signal(24, FULL).load).toBe(1)
  })
})

describe('call lamp (CALL-03)', () => {
  it('shines while anything calls and the power is on', () => {
    const director = running()
    expect(director.leds(10).call).toBe(0)
    director.calls(2)
    expect(director.leds(10).call).toBe(1)
    director.calls(1)
    expect(director.leds(10).call).toBe(1)
    director.calls(0)
    expect(director.leds(10).call).toBe(0)
    director.calls(1)
    director.powerOff(11)
    expect(director.leds(11).call).toBe(0)
  })
})

describe('effects that a program asks for (API-04)', () => {
  it('plays a glitch, a flash and a roll', () => {
    const director = running()
    expect(director.play('glitch', 10)).toBe(true)
    expect(director.signal(10.05, FULL).glitch).toBeGreaterThan(0.5)
    expect(director.play('flash', 20)).toBe(true)
    expect(director.signal(20.01, FULL).flash).toBeGreaterThan(0.2)
    expect(director.play('roll', 30)).toBe(true)
    expect(director.signal(30.1, FULL).roll).toBeGreaterThan(0.3)
    expect(director.isAnimating(30.5)).toBe(true)
    expect(director.signal(31, FULL)).toEqual(STEADY_SIGNAL)
    expect(director.stats()).toMatchObject({ glitches: 1, flashes: 1 })
  })

  it.each([
    ['reduced motion', true, FULL],
    ['effects off', false, OFF],
    ['subtle effects', false, SUBTLE],
  ])('with %s only the flash is left, as with the bell (FX-08)', (_name, reduced, settings) => {
    const director = running(reduced, settings)
    expect([director.play('glitch', 10), director.play('roll', 11), director.play('flash', 12)]).toEqual([false, false, true])
    expect(director.signal(12.01, settings)).toMatchObject({ glitch: 0, roll: 0 })
  })

  it('NFR-08 shares three a second with everything else, and leaves the last to the bell', () => {
    const director = running()
    expect(director.play('flash', 10)).toBe(true)
    expect(director.play('glitch', 10.1)).toBe(false)
    expect(director.mayChange(10.4)).toBe(true)
    expect(director.play('flash', 10.8)).toBe(false)
    expect(director.mayChange(10.8)).toBe(false)
    director.bell(10.8)
    expect(director.stats().flashes).toBe(2)
  })

  it('NFR-08 a change that spreads needs one place, as long as nothing else has begun', () => {
    const director = running()
    expect(director.mayChange(10)).toBe(true)
    expect([director.mayChange(10.1), director.mayChange(10.1, 10), director.mayChange(10.2, 10.1)]).toEqual([false, true, true])
    // It counts as of when it was last seen: the gap begins there.
    expect(director.mayChange(10.5)).toBe(false)
    expect(director.mayChange(10.6)).toBe(true)
    expect(director.mayChange(10.7, 10.2)).toBe(false)
  })

  it('does nothing while the tube is dark', () => {
    const director = make()
    expect(director.play('flash', 1)).toBe(false)
    expect(director.mayChange(1)).toBe(false)
    expect(director.mayChange(1, 0.9)).toBe(false)
  })
})
