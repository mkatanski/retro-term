import { describe, expect, it } from 'vitest'
import { fadedLight } from './stroke-fade'

describe('fadedLight', () => {
  it.each(['amber', 'green', 'ice', 'p7', 'color'] as const)('RADAR-01 is what the %s tube leaves of a stroke, whatever frames the time is cut into', (phosphor) => {
    const tube = { phosphor, effects: 'full' } as const
    expect(fadedLight(0.9, 0, tube)).toBeCloseTo(0.9, 6)
    let before = 0.9
    for (const seconds of [0.01, 0.03, 0.06, 0.1, 0.2]) {
      const now = fadedLight(0.9, seconds, tube)
      expect(now).toBeLessThan(before)
      expect(now).toBeGreaterThan(0)
      before = now
    }
  })

  it('goes faster with less of the effects', () => {
    const at = (effects: 'subtle' | 'full'): number => fadedLight(0.9, 0.05, { phosphor: 'amber', effects })
    expect(at('subtle')).toBeLessThan(at('full'))
  })
})
