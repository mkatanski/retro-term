import { describe, expect, it } from 'vitest'
import { BELT, RING_CPU, bearingOf, distanceOf, ringDistance, sizeOf } from './echo-place'

const MB = 1024 * 1024

describe('RADAR-02 where an echo lies', () => {
  it('takes the bearing from the pid alone', () => {
    expect(bearingOf(4312)).toBe(bearingOf(4312))
    for (const pid of [1, 2, 99, 4312, 99_999, 4_194_304]) {
      expect(bearingOf(pid)).toBeGreaterThanOrEqual(0)
      expect(bearingOf(pid)).toBeLessThan(2 * Math.PI)
    }
  })

  it('spreads neighbouring pids around the scope', () => {
    const sectors = new Set(Array.from({ length: 24 }, (_, index) => Math.floor((bearingOf(5000 + index) / (2 * Math.PI)) * 12)))
    expect(sectors.size).toBe(12)
    expect(Math.abs(bearingOf(701) - bearingOf(700))).toBeGreaterThan(1)
  })

  it('puts busy processes near the centre', () => {
    const distances = [0, 0.5, 1, 5, 10, 50, 100, 400].map((cpu) => distanceOf(cpu, 77))
    expect([...distances].sort((a, b) => b - a)).toEqual(distances)
    expect(distanceOf(400, 77)).toBeGreaterThan(0.05)
    expect(distanceOf(100, 77)).toBeLessThan(0.35)
  })

  it('keeps an echo where it is while its load stays', () => {
    expect(distanceOf(12.5, 900)).toBe(distanceOf(12.5, 900))
  })

  it('lays the idle ones out as a belt, not as a line', () => {
    const idle = Array.from({ length: 200 }, (_, index) => distanceOf(0, 300 + index * 7))
    expect(Math.min(...idle)).toBeGreaterThanOrEqual(BELT.inner)
    expect(Math.max(...idle)).toBeLessThanOrEqual(BELT.outer)
    expect(Math.max(...idle) - Math.min(...idle)).toBeGreaterThan((BELT.outer - BELT.inner) * 0.9)
  })

  it('has its rings where 1, 10 and 100 % lie, whatever the pid', () => {
    expect(RING_CPU).toEqual([1, 10, 100])
    for (const cpu of RING_CPU) {
      expect(distanceOf(cpu, 1)).toBeCloseTo(ringDistance(cpu), 6)
      expect(distanceOf(cpu, 31_337)).toBeCloseTo(ringDistance(cpu), 6)
    }
  })

  it('survives numbers that make no sense', () => {
    for (const cpu of [-5, Number.NaN, Number.POSITIVE_INFINITY, 1e12]) {
      expect(distanceOf(cpu, 5)).toBeGreaterThan(0)
      expect(distanceOf(cpu, 5)).toBeLessThanOrEqual(BELT.outer)
    }
    expect(distanceOf(1e12, 5)).toBe(distanceOf(400, 5))
    expect(Number.isFinite(bearingOf(Number.NaN))).toBe(true)
    expect(sizeOf(Number.NaN)).toBe(0)
  })

  it('takes the size from the memory', () => {
    const sizes = [0, 4 * MB, 64 * MB, 512 * MB, 4096 * MB, 1e15].map(sizeOf)
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes)
    expect(sizes[0]).toBe(0)
    expect(sizes.at(-1)).toBe(1)
    expect(sizeOf(512 * MB)).toBeGreaterThan(sizeOf(64 * MB) + 0.2)
  })
})
