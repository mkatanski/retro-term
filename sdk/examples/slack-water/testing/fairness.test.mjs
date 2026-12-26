import { describe, expect, it } from 'vitest'
import { playWatches } from './fairness.mjs'
import { blindToShips, careful, straightHome } from './operators.mjs'

const WATCHES = 200

describe('SW-11 a watch is fair', () => {
  it('lets a careful operator through 95 of 100 watches without an incident, with one order a sweep', () => {
    const { withIncident, ships, handled, handedOver } = playWatches(careful, WATCHES)
    expect(withIncident).toBeLessThanOrEqual(WATCHES * 0.05)
    // And not by leaving the ships outside.
    expect(handled / ships).toBeGreaterThan(0.9)
    expect(handedOver / WATCHES).toBeLessThan(2)
  }, 120_000)

  // The second is the stricter one: without it, a game about shoals would pass.
  it.each([['sends every ship straight home, whatever is in the way', straightHome], ['steers clear of the shoals, but never looks at other ships', blindToShips]])(
    'gives one who %s an incident in 80 of 100', (_name, operator) => {
      expect(playWatches(operator, WATCHES).withIncident).toBeGreaterThanOrEqual(WATCHES * 0.8)
    }, 120_000)
})
