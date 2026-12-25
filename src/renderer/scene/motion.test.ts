import { describe, expect, it } from 'vitest'
import { createFollower } from './motion'

const path = (follower: ReturnType<typeof createFollower>, from: number, to: number): number[] =>
  Array.from({ length: Math.round((to - from) * 100) + 1 }, (_, index) => follower.at(from + index / 100))

describe('SCENE-01 a value that follows', () => {
  it('stands still until it is told to go', () => {
    const needle = createFollower(3, 9, 0.6)
    expect([needle.at(0), needle.at(100)]).toEqual([3, 3])
    expect(needle.isStill(0, 1)).toBe(true)
  })

  it('leaves slowly, passes its target a little, and comes to rest there', () => {
    const needle = createFollower(0, 9, 0.6)
    needle.aim(1, 10)
    const way = path(needle, 10, 12)
    expect(way[0]).toBeCloseTo(0, 9)
    expect(way[1]).toBeLessThan(0.01)
    expect(Math.max(...way)).toBeGreaterThan(1.02)
    expect(Math.max(...way)).toBeLessThan(1.15)
    expect(needle.isStill(10.2, 1)).toBe(false)
    expect(needle.isStill(12, 1)).toBe(true)
    expect(needle.at(12)).toBeCloseTo(1, 3)
  })

  it('keeps its place and its speed when the target changes on the way', () => {
    const needle = createFollower(0, 9, 0.6)
    needle.aim(1, 0)
    const [before, now] = [needle.at(0.099), needle.at(0.1)]
    needle.aim(-5, 0.1)
    expect(needle.at(0.1)).toBeCloseTo(now, 9)
    expect(needle.at(0.101) - now).toBeCloseTo(now - before, 2)
    expect(needle.at(3)).toBeCloseTo(-5, 3)
  })

  it('can also be there at once', () => {
    const needle = createFollower(0, 9, 0.6)
    needle.aim(1, 0)
    needle.jump(4)
    expect(needle.at(0.1)).toBe(4)
    expect(needle.isStill(0.1, 1)).toBe(true)
  })
})
