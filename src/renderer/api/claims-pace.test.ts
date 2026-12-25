import { describe, expect, it } from 'vitest'
import type { KeyClaim } from '../contracts/buttons'
import { createClaimsPace } from './claims-pace'

const claims = (legend: string, light = 0): ReadonlyMap<number, KeyClaim> =>
  new Map([[1, { legend, light, press: () => undefined, release: () => undefined }]])

function setup() {
  const set: ReadonlyMap<number, KeyClaim>[] = []
  return { set, pace: createClaimsPace((next) => { set.push(next) }) }
}

describe('createClaimsPace', () => {
  it('API-08 the body of the monitor is not rendered anew more than three times a second for its legends', () => {
    const { pace, set } = setup()
    for (let frame = 0; frame < 120; frame += 1) pace.offer(claims(`L${frame}`), frame / 120)
    expect(set.length).toBeLessThanOrEqual(4)
    const last = claims('LAST')
    pace.offer(last, 0.99)
    const next = pace.nextChange(0.99)
    expect(Number.isFinite(next)).toBe(true)
    pace.offer(last, next)
    expect(set.at(-1)).toBe(last)
    expect(pace.nextChange(next)).toBe(Number.POSITIVE_INFINITY)
  })

  it('a lamp does not wait, and the same claims are not set twice', () => {
    const { pace, set } = setup()
    const first = claims('A')
    pace.offer(first, 0)
    pace.offer(first, 0.01)
    pace.offer(claims('A', 1), 0.02)
    expect(set).toHaveLength(2)
  })

  it('API-05 what the user does counts at once', () => {
    const { pace, set } = setup()
    pace.offer(claims('A'), 0)
    pace.set(new Map())
    expect(set.at(-1)?.size).toBe(0)
  })
})
