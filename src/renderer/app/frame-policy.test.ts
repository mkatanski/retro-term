import { describe, expect, it } from 'vitest'
import { createFramePolicy, type FrameDemand, type FramePolicy } from './frame-policy'

const STILL: FrameDemand = { changed: false, animating: false, restless: false, fading: false, nextBlink: Number.POSITIVE_INFINITY }

/** Runs a display of the given rate and returns the times at which a frame was drawn. */
function run(policy: FramePolicy, from: number, seconds: number, hertz: number, demand: (t: number) => FrameDemand): number[] {
  const drawn: number[] = []
  for (let index = 0; index < seconds * hertz; index += 1) {
    const t = from + index / hertz
    if (policy.plan(t, demand(t)).draw) drawn.push(t)
  }
  return drawn
}

describe('createFramePolicy', () => {
  it('NFR-02 draws every frame while content changes', () => {
    expect(run(createFramePolicy(), 0, 1, 120, () => ({ ...STILL, changed: true, restless: true }))).toHaveLength(120)
  })

  it('NFR-03 draws a change once, then nothing while nothing moves', () => {
    const policy = createFramePolicy()
    expect(policy.plan(5, { ...STILL, changed: true })).toEqual({ draw: true, next: Number.POSITIVE_INFINITY })
    expect(run(policy, 5.01, 3, 60, () => STILL)).toEqual([])
    expect(policy.plan(9, STILL).next).toBe(Number.POSITIVE_INFINITY)
  })

  it('NFR-03 a restless picture runs at the full rate for 2 s after the last change, then at 30 fps', () => {
    const policy = createFramePolicy()
    policy.plan(0, { ...STILL, changed: true })
    const drawn = run(policy, 1 / 120, 6, 120, () => ({ ...STILL, restless: true }))
    expect(drawn.filter((t) => t < 1.9)).toHaveLength(227)
    for (const from of [2.5, 3.5, 4.5]) {
      const perSecond = drawn.filter((t) => t >= from && t < from + 1).length
      expect(perSecond).toBeLessThanOrEqual(30)
      expect(perSecond).toBeGreaterThanOrEqual(29)
    }
  })

  it.each([48, 60, 75, 100, 120, 144])('NFR-03 the idle rate stays at or below 30 fps on a %i Hz display', (hertz) => {
    const drawn = run(createFramePolicy(), 100, 4, hertz, () => ({ ...STILL, restless: true }))
    expect(drawn.length / 4).toBeLessThanOrEqual(30.3)
    expect(drawn.length / 4).toBeGreaterThan(20)
  })

  it('NFR-03 lets the afterglow of a change fade out and then rests', () => {
    const policy = createFramePolicy()
    policy.plan(0, { ...STILL, changed: true, fading: true })
    const drawn = run(policy, 1 / 60, 10, 60, () => ({ ...STILL, fading: true }))
    const last = drawn.at(-1) ?? 0
    expect(last).toBeGreaterThan(1.8)
    expect(last).toBeLessThan(4)
    expect(policy.plan(11, { ...STILL, fading: true })).toEqual({ draw: false, next: Number.POSITIVE_INFINITY })
  })

  it('NFR-03 wakes only for the blink of the cursor when nothing else moves', () => {
    const policy = createFramePolicy()
    const nextBlink = (t: number): number => (Math.floor(t * 2) + 1) / 2
    policy.plan(0, { ...STILL, changed: true, nextBlink: nextBlink(0) })
    expect(policy.plan(0.1, { ...STILL, nextBlink: 0.5 })).toEqual({ draw: false, next: 0.5 })
    expect(run(policy, 0.2, 3, 60, (t) => ({ ...STILL, nextBlink: nextBlink(t) }))).toHaveLength(6)
  })

  it('CRT-05 draws on after a blink until the cursor has stopped glowing, then rests', () => {
    const policy = createFramePolicy()
    const nextBlink = (t: number): number => (Math.floor(t * 2) + 1) / 2
    policy.plan(0, { ...STILL, changed: true, fading: true, nextBlink: nextBlink(0) })
    const drawn = run(policy, 10, 3, 60, (t) => ({ ...STILL, fading: true, nextBlink: nextBlink(t) }))
    for (const blink of [10.5, 11, 11.5, 12]) {
      const frames = drawn.filter((t) => t >= blink - 1e-6 && t < blink + 0.5 - 1e-6)
      expect(frames.length).toBeGreaterThanOrEqual(8)
      expect((frames.at(-1) ?? 0) - blink).toBeGreaterThan(0.3)
      expect((frames.at(-1) ?? 0) - blink).toBeLessThan(0.45)
    }
  })

  it('asks for the very next frame while a transient runs', () => {
    expect(createFramePolicy().plan(3, { ...STILL, animating: true })).toEqual({ draw: true, next: 3 })
  })
})
