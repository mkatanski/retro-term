import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createEffectsDirector } from '../effects'
import { createPictureGate } from './picture-gate'

const settings = (patch: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...patch })
const START = settings({ brightness: 0.5, glow: 0.5 })

/** `places`: how many changes there is room for. */
function setup(places: number) {
  let left = places
  const gate = createPictureGate(START, () => left-- > 0)
  let shown = START
  const go = (patch: Partial<Settings>, free: readonly (keyof Settings)[] = []): Settings => {
    shown = gate.pass(shown, settings({ ...shown, ...patch }), 0, new Set(free))
    return shown
  }
  return { go, left: () => left }
}

describe('what programs do to the whole picture (NFR-08)', () => {
  it('another phosphor, effect level or text size takes one of the places, and waits when there is none', () => {
    const { go } = setup(1)
    expect(go({ phosphor: 'green' }).phosphor).toBe('green')
    expect(go({ phosphor: 'ice' }).phosphor).toBe('green')
    expect(go({ effects: 'off' }).effects).toBe('full')
    expect(go({ fontSize: 50 }).fontSize).toBe(DEFAULT_SETTINGS.fontSize)
  })

  it('a fade takes no place: light that only grows, or only fades, does not flash', () => {
    const { go, left } = setup(1)
    for (let brightness = 0.5; brightness >= 0; brightness -= 0.02) expect(go({ brightness }).brightness).toBe(brightness)
    expect(left()).toBe(1)
  })

  it('turning back takes one', () => {
    const { go } = setup(1)
    go({ brightness: 0.1 })
    expect(go({ brightness: 0.9 }).brightness).toBe(0.9)
    expect(go({ brightness: 0.1 }).brightness).toBe(0.9)
  })

  it('one light cannot take over from another', () => {
    const { go } = setup(0)
    go({ brightness: 0.6 })
    expect(go({ glow: 0.4 }).glow).toBe(0.5)
    expect(go({ glow: 0.6 }).glow).toBe(0.6)
  })

  it('a ripple too small to be a flash passes, but cannot creep', () => {
    const { go } = setup(0)
    go({ brightness: 0.6 })
    expect(go({ brightness: 0.58 }).brightness).toBe(0.58)
    expect(go({ brightness: 0.56 }).brightness).toBe(0.58)
  })

  it('what cannot be seen at once never waits, nor what the user does', () => {
    const { go } = setup(0)
    expect(go({ hum: 1, phosphor: 'green' })).toMatchObject({ hum: 1, phosphor: 'amber' })
    expect(go({ phosphor: 'green', brightness: 0.9 }, ['phosphor'])).toMatchObject({ phosphor: 'green', brightness: 0.9 })
    expect(go({ phosphor: 'ice', brightness: 0.1 }, ['brightness'])).toMatchObject({ phosphor: 'green', brightness: 0.1 })
  })

  it('returns the settings shown while all has to wait', () => {
    const gate = createPictureGate(START, () => false)
    expect(gate.pass(START, settings({ ...START, phosphor: 'ice' }), 0, new Set())).toBe(START)
  })

  it('a program that sets everything in every frame, and a bell with it, stay below four flashes a second', () => {
    const director = createEffectsDirector({ reducedMotion: () => false, random: () => 0.5 })
    director.powerOn(0)
    director.signal(5, START)
    const gate = createPictureGate(START, director.mayChange)
    let shown = START
    const turns: number[] = []
    let [light, direction, flashes] = [0.5, 0, 0]
    for (let frame = 0; frame < 1200; frame += 1) {
      const t = 10 + frame / 120
      director.bell(t)
      if (director.stats().flashes > flashes) turns.push(t, t)
      ;({ flashes } = director.stats())
      shown = gate.pass(shown, settings({ brightness: (frame % 7) / 6, glow: (frame % 3) / 2 }), t, new Set())
      const next = shown.brightness + shown.glow
      if (Math.abs(next - light) > 0.05 && Math.sign(next - light) !== direction) {
        direction = Math.sign(next - light)
        turns.push(t)
      }
      light = next
    }
    const most = Math.max(...turns.map((time) => turns.filter((other) => other >= time && other <= time + 1).length))
    // A flash is a pair of opposing changes.
    expect(Math.floor(most / 2)).toBeLessThanOrEqual(3)
    expect(turns.length).toBeGreaterThan(10)
  })
})
