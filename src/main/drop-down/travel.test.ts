import { describe, expect, it } from 'vitest'
import { LOWER_SECONDS, RAISE_SECONDS, Travel } from './travel'

describe('DROP-03 Travel', () => {
  it('takes 0.45 s for the whole way down, slowing down', () => {
    const travel = new Travel({ from: -962, to: 38, fullWay: 1000, start: 10 })
    expect(LOWER_SECONDS).toBe(0.45)
    expect(travel.at(10)).toBe(-962)
    expect(travel.at(10.225)).toBe(Math.round(-962 + 1000 * (1 - 0.5 ** 3)))
    expect(travel.at(10.4501)).toBe(38)
    expect(travel.at(99)).toBe(38)
    expect(travel.isDone(10.44)).toBe(false)
    expect(travel.isDone(10.4501)).toBe(true)
  })

  it('takes 0.3 s upwards, picking up speed', () => {
    expect(RAISE_SECONDS).toBe(0.3)
    const travel = new Travel({ from: 38, to: -962, fullWay: 1000, start: 0 })
    expect(travel.at(0.15)).toBe(Math.round(38 - 1000 * 0.5 ** 3))
    expect(travel.at(0.3)).toBe(-962)
  })

  it('always moves the same way and in whole points', () => {
    const travel = new Travel({ from: -700, to: 25, fullWay: 725, start: 0 })
    let last = -700
    for (let t = 0; t <= 0.46; t += 0.004) {
      const y = travel.at(t)
      expect(Number.isInteger(y)).toBe(true)
      expect(y).toBeGreaterThanOrEqual(last)
      last = y
    }
  })

  it('needs less time for a part of the way and none for none', () => {
    const half = new Travel({ from: -462, to: 38, fullWay: 1000, start: 0 })
    expect(half.isDone(0.224)).toBe(false)
    expect(half.isDone(0.2251)).toBe(true)
    const none = new Travel({ from: 38, to: 38, fullWay: 1000, start: 5 })
    expect(none.isDone(5)).toBe(true)
    expect(none.at(5)).toBe(38)
  })

  it('can be followed with the eye: not half of the way down within the first 80 ms', () => {
    const travel = new Travel({ from: -705, to: 33, fullWay: 738, start: 0 })
    expect(travel.at(0.08)).toBeLessThan(-705 + 738 / 2)
  })
})
