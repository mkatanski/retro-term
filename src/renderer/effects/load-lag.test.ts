import { describe, expect, it } from 'vitest'
import { createLoadLag } from './load-lag'

describe('load lag (LOAD-02)', () => {
  it('has covered nine tenths of the way after 2 s, and arrives', () => {
    const lag = createLoadLag()
    lag.level(10)
    lag.set(1)
    expect(lag.level(10)).toBe(0)
    expect(lag.level(10.5)).toBeGreaterThan(0.2)
    expect(lag.level(10.5)).toBeLessThan(0.6)
    expect(lag.level(12)).toBeCloseTo(0.9, 1)
    expect(lag.level(15)).toBe(1)
  })

  it('starts from the moment of the change, however long nobody has looked', () => {
    const lag = createLoadLag()
    lag.level(0)
    lag.set(0.8)
    expect(lag.level(600)).toBe(0)
    expect(lag.level(602)).toBeGreaterThan(0.6)
  })

  it('follows a load that turns round without a jump', () => {
    const lag = createLoadLag()
    lag.level(0)
    let previous = lag.level(0)
    for (let ms = 0; ms < 12_000; ms += 10) {
      if (ms % 2000 === 0) lag.set(ms % 4000 === 0 ? 1 : 0.1)
      const level = lag.level(ms / 1000)
      expect(Math.abs(level - previous)).toBeLessThan(0.03)
      previous = level
    }
  })

  it('gives the same whether it is asked often or seldom', () => {
    const [often, seldom] = [createLoadLag(), createLoadLag()]
    for (const lag of [often, seldom]) {
      lag.level(0)
      lag.set(0.7)
      lag.level(0)
    }
    for (let ms = 0; ms < 1500; ms += 8) often.level(ms / 1000)
    expect(often.level(1.5)).toBeCloseTo(seldom.level(1.5), 5)
  })

  it('says when to look again, and that nothing is left to do', () => {
    const lag = createLoadLag()
    expect(lag.nextChange(0)).toBe(Infinity)
    lag.level(0)
    lag.set(0.5)
    expect(lag.nextChange(0)).toBeGreaterThan(0)
    expect(lag.nextChange(0)).toBeLessThanOrEqual(0.1)
    for (let t = 0; t < 6; t += 0.1) lag.level(t)
    expect(lag.level(6)).toBe(0.5)
    expect(lag.nextChange(6)).toBe(Infinity)
  })

  it('moves in steps too small to see, so that a picture at rest is not drawn for nothing', () => {
    const lag = createLoadLag()
    lag.level(0)
    lag.set(0.05)
    const levels = new Set<number>()
    for (let ms = 0; ms < 8000; ms += 5) levels.add(lag.level(ms / 1000))
    expect(levels.size).toBeLessThan(8)
  })

  it('falls to nothing at once when it is reset, and starts again from there', () => {
    const lag = createLoadLag()
    lag.level(0)
    lag.set(1)
    lag.level(0)
    lag.level(3)
    lag.reset()
    expect(lag.level(3)).toBe(0)
    expect(lag.level(3.5)).toBeGreaterThan(0.2)
  })

  it.each([NaN, -1, 7])('keeps %s within 0..1', (load) => {
    const lag = createLoadLag()
    lag.level(0)
    lag.set(load)
    lag.level(0)
    const level = lag.level(20)
    expect(level).toBeGreaterThanOrEqual(0)
    expect(level).toBeLessThanOrEqual(1)
  })
})
