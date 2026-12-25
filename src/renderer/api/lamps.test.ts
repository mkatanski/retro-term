import { describe, expect, it } from 'vitest'
import type { LedState } from '../contracts/signal'
import { createHeldLamps } from './lamps'

const LEDS: LedState = { power: 1, activity: 0.4, fault: 0, call: 1 }

describe('createHeldLamps', () => {
  it('API-04 a held lamp has the light the program wants, the others keep theirs', () => {
    const lamps = createHeldLamps()
    expect(lamps.over(LEDS, { fault: 0.7 }, 0)).toEqual({ ...LEDS, fault: 0.7 })
    expect(lamps.over(LEDS, { activity: 0 }, 1)).toEqual({ ...LEDS, activity: 0 })
    expect(lamps.over(LEDS, {}, 2)).toBe(LEDS)
  })

  it('goes out with the monitor, and never gets brighter than a lamp can be', () => {
    const lamps = createHeldLamps()
    expect(lamps.over({ ...LEDS, power: 0.5 }, { fault: 1 }, 0).fault).toBe(0.5)
    expect(lamps.over({ ...LEDS, power: 0 }, { fault: 1 }, 1).fault).toBe(0)
    expect(createHeldLamps().over(LEDS, { fault: 7, activity: Number.NaN }, 0)).toMatchObject({ fault: 1, activity: 0 })
  })

  it('CTRL-04 blinks at most three times a second, however often a program asks', () => {
    const lamps = createHeldLamps()
    let [lit, changes] = [false, 0]
    for (let frame = 0; frame < 1200; frame += 1) {
      const isLit = lamps.over(LEDS, { fault: frame % 2 }, frame / 120).fault > 0
      if (isLit !== lit) changes += 1
      lit = isLit
    }
    expect(changes).toBeGreaterThan(20)
    expect(changes).toBeLessThanOrEqual(10 * 6)
  })

  it.each([[1, 0], [0, 1]])('CTRL-04 nor when it is held at %i and given back in turns, with an own light of %i', (light, own) => {
    const lamps = createHeldLamps()
    const leds = { ...LEDS, fault: own }
    let [shown, changes] = [own, 0]
    for (let frame = 0; frame < 1200; frame += 1) {
      const { fault } = lamps.over(leds, frame % 2 === 0 ? { fault: light } : {}, frame / 120)
      if (fault !== shown) changes += 1
      shown = fault
    }
    expect(changes).toBeGreaterThan(20)
    expect(changes).toBeLessThanOrEqual(10 * 6)
  })

  it('CTRL-04 goes back to the light of the monitor as soon as it may, and tells when', () => {
    const lamps = createHeldLamps()
    expect(lamps.over(LEDS, { fault: 1 }, 1).fault).toBe(1)
    expect(lamps.over(LEDS, {}, 1.05).fault).toBe(1)
    const next = lamps.nextChange(1.05)
    expect(next).toBeGreaterThan(1.05)
    expect(next).toBeLessThan(1.25)
    expect(lamps.over(LEDS, {}, next)).toBe(LEDS)
    expect(lamps.nextChange(next)).toBe(Number.POSITIVE_INFINITY)
  })

  it('CTRL-04 counts a turn of its own light before it is held', () => {
    const lamps = createHeldLamps()
    lamps.over(LEDS, {}, 0)
    lamps.over({ ...LEDS, fault: 1 }, {}, 1)
    expect(lamps.over({ ...LEDS, fault: 1 }, { fault: 0 }, 1.05).fault).toBe(1)
    expect(lamps.over({ ...LEDS, fault: 1 }, { fault: 0 }, 1.2).fault).toBe(0)
  })

  it('goes dark with the monitor while it waits to go back', () => {
    const lamps = createHeldLamps()
    lamps.over(LEDS, { fault: 1 }, 1)
    expect(lamps.over({ power: 0.5, activity: 0, fault: 0, call: 0 }, {}, 1.05).fault).toBe(0.5)
    expect(lamps.over({ power: 0, activity: 0, fault: 0, call: 0 }, {}, 1.06).fault).toBe(0)
  })

  it('a slow glow passes, and what had to wait comes later', () => {
    const lamps = createHeldLamps()
    for (let light = 0; light < 1; light += 0.1) expect(lamps.over(LEDS, { fault: light }, light).fault).toBe(light)
    expect(lamps.over(LEDS, { fault: 0 }, 1).fault).toBe(0)
    expect(lamps.over(LEDS, { fault: 1 }, 1.05).fault).toBe(0)
    const next = lamps.nextChange(1.05)
    expect(next).toBeGreaterThan(1.05)
    expect(lamps.over(LEDS, { fault: 1 }, next).fault).toBe(1)
    expect(lamps.nextChange(next)).toBe(Number.POSITIVE_INFINITY)
  })
})
