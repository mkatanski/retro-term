import { API_LIMITS } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { CallBudget } from './call-budget'

const { burst, callsPerSecond, bytesPerCall, lineBytes } = API_LIMITS

describe('API-08 calls a second', () => {
  const start = (): { budget: CallBudget; pass: (seconds: number) => void; many: () => number } => {
    let time = 100
    const budget = new CallBudget(() => time)
    const many = (): number => {
      let count = 0
      while (budget.take(1)) count += 1
      return count
    }
    return { budget, many, pass: (seconds) => { time += seconds } }
  }

  it('allows a burst, then so many a second for as long as one likes', () => {
    const { many, pass } = start()
    expect(many()).toBe(burst)
    pass(1)
    expect(many()).toBe(callsPerSecond)
    pass(0.5)
    expect(many()).toBe(callsPerSecond / 2)
    pass(1000)
    expect(many()).toBe(burst)
  })

  it('counts a long line as several calls', () => {
    const { budget, many } = start()
    budget.take(bytesPerCall)
    budget.take(bytesPerCall + 1)
    expect(many()).toBe(burst - 3)
  })

  it('takes the longest line while there is anything left, and is in debt afterwards', () => {
    const { budget, many, pass } = start()
    for (let count = 1; count < burst; count += 1) budget.take(1)
    expect(budget.take(lineBytes)).toBe(true)
    expect(budget.take(1)).toBe(false)
    pass((lineBytes / bytesPerCall - 2) / callsPerSecond)
    expect(many()).toBe(0)
    pass(2.5 / callsPerSecond)
    expect(many()).toBe(1)
  })

  it('tells how long to wait until it is worth asking again', () => {
    const { budget, many, pass } = start()
    expect(budget.wait).toBe(0)
    many()
    const { wait } = budget
    expect(wait).toBeGreaterThan(0.05)
    expect(wait).toBeLessThan(0.2)
    pass(wait)
    expect(budget.wait).toBeCloseTo(0)
    expect(many()).toBeGreaterThan(callsPerSecond * 0.05)
  })
})
