import { describe, expect, it } from 'vitest'
import { atSpeed, beamAngle, echoLight, lastPass } from './sweep'

const SWEEP_SECONDS = 5
const turning = (since: number): { since: number; sweep: number } => ({ since, sweep: SWEEP_SECONDS })

describe('RADAR beam', () => {
  it('starts straight up and turns clockwise once per sweep', () => {
    expect(beamAngle(10, turning(10))).toBe(0)
    expect(beamAngle(10 + SWEEP_SECONDS / 4, turning(10))).toBeCloseTo(Math.PI / 2, 9)
    expect(beamAngle(10 + SWEEP_SECONDS * 3.5, turning(10))).toBeCloseTo(Math.PI, 9)
  })

  it('knows when it last pointed at a bearing', () => {
    const since = 3
    const east = Math.PI / 2
    expect(lastPass(since + SWEEP_SECONDS / 4, turning(since), east)).toBeCloseTo(since + SWEEP_SECONDS / 4, 9)
    expect(lastPass(since + SWEEP_SECONDS / 2, turning(since), east)).toBeCloseTo(since + SWEEP_SECONDS / 4, 9)
    expect(lastPass(since + SWEEP_SECONDS * 1.3, turning(since), east)).toBeCloseTo(since + SWEEP_SECONDS * 1.25, 9)
    // Not yet reached: the answer lies before the start.
    expect(lastPass(since + SWEEP_SECONDS / 8, turning(since), east)).toBeLessThan(since)
  })

  it('goes on from where it is at another speed', () => {
    const slow = turning(2)
    const fast = atSpeed(9, slow, 2)
    expect(beamAngle(9, fast)).toBeCloseTo(beamAngle(9, slow), 9)
    expect(beamAngle(9.5, fast)).toBeCloseTo((beamAngle(9, slow) + Math.PI / 2) % (2 * Math.PI), 9)
  })

  it('lights an echo up as it passes and lets it fade to its resting light', () => {
    expect(echoLight(0, 0.3)).toBeGreaterThan(1.5)
    expect(echoLight(0, 0.3)).toBeLessThanOrEqual(2)
    const fading = [0, 0.2, 0.5, 1, 2, 4].map((age) => echoLight(age, 0.3))
    expect([...fading].sort((a, b) => b - a)).toEqual(fading)
    expect(echoLight(SWEEP_SECONDS, 0.3)).toBeCloseTo(0.3, 1)
    expect(echoLight(-1, 0.3)).toBe(echoLight(0, 0.3))
  })

  it('lets the echo of an ended process fade from the light it has', () => {
    expect(echoLight(2, 0.3, 0)).toBe(echoLight(2, 0.3))
    expect(echoLight(2.1, 0.3, 0.1)).toBeGreaterThan(echoLight(2.1, 0.3) * 0.85)
    expect(echoLight(5, 0.3, 3)).toBeLessThan(0.01)
  })
})
