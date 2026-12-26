import { describe, expect, it } from 'vitest'
import { playWatch } from './play.mjs'

describe('SW-30 the whole game is on the screen', () => {
  it('can be played by somebody who sees nothing but 80 by 24 characters', async () => {
    const { playing, paused, report, exitCode, isGivenBack } = await playWatch({ seed: 4711, sweepMs: 60 })
    expect(playing).toMatch(/SHIP {8}BRG {2}RNG {2}CRS SPD {2}TO/)
    expect(playing).toContain('GENERATOR')
    // Three sweeps long nothing moved, and nobody was to be seen.
    expect(paused).toContain('PAUSED')
    expect(paused).not.toMatch(/MOUTH|BRG|GENERATOR/)
    expect(report).toContain('YOUR WATCH IS OVER')
    expect(report).toContain('SEED 4711')
    expect(Number(/HANDLED +(\d+) OF/.exec(report)?.[1])).toBeGreaterThan(10)
    expect([exitCode, isGivenBack]).toEqual([0, true])
  }, 120_000)
})
