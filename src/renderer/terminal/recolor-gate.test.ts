import { describe, expect, it } from 'vitest'
import { createFlashGate } from '../effects/flash-gate'
import { PHOSPHORS } from '../gpu/phosphor'
import { DEFAULT_PALETTE, type Palette } from './palette'
import { RecolorGate } from './recolor-gate'

const FREE = 80

/** A screen on which each colour of the palette has so many cells, and a budget that says no when it is told to. */
function makeGate(cells: Readonly<Record<number, number>>, phosphor = PHOSPHORS.color) {
  const budget = { isOpen: true, asked: 0 }
  const gate = new RecolorGate({ mayChange: () => (budget.asked += 1, budget.isOpen), freeCells: () => FREE })
  let shown: Palette = DEFAULT_PALETTE
  const cellsIn = (isAmong: Uint8Array): number => isAmong.reduce((sum, is, index) => sum + (is === 1 ? cells[index] ?? 0 : 0), 0)
  const set = (time: number, colors: Readonly<Record<number, number>>): boolean => {
    const wanted = Uint32Array.from(shown, (color, index) => colors[index] ?? color)
    const may = gate.allows(time, { from: shown, to: wanted, phosphor, cellsIn })
    if (may) shown = wanted
    return may
  }
  return { budget, set }
}

describe('RecolorGate', () => {
  it('COLOR-08 asks the budget before much of the screen changes its light, and waits for it', () => {
    const { set, budget } = makeGate({ 1: 1000 })
    expect(set(1, { 1: 0xffffff })).toBe(true)
    expect(budget.asked).toBe(1)
    budget.isOpen = false
    expect(set(1.02, { 1: 0x000000 })).toBe(false)
    budget.isOpen = true
    expect(set(1.5, { 1: 0x000000 })).toBe(true)
    expect(budget.asked).toBe(3)
  })

  it('COLOR-08 colours that hardly anything on the screen has change as often as they like', () => {
    const { set, budget } = makeGate({ 1: FREE, 2: 0 })
    for (let frame = 0; frame < 100; frame += 1) expect(set(frame / 60, { 1: frame % 2 === 0 ? 0xffffff : 0, 2: frame % 2 === 0 ? 0xffffff : 0 })).toBe(true)
    expect(budget.asked).toBe(0)
  })

  it('COLOR-08 many small changes one after the other count together', () => {
    const { set, budget } = makeGate({ 1: 60, 2: 60, 3: 60 })
    expect(set(1, { 1: 0xffffff })).toBe(true)
    expect(budget.asked).toBe(0)
    expect(set(1.1, { 2: 0xffffff })).toBe(true)
    expect(budget.asked).toBe(1)
    // That was the flash of both.
    expect(set(1.2, { 3: 0xffffff })).toBe(true)
    expect(budget.asked).toBe(1)
    expect(set(1.3, { 1: 0 })).toBe(true)
    expect(budget.asked).toBe(2)
  })

  it('COLOR-08 but not those of a second ago', () => {
    const { set, budget } = makeGate({ 1: 60, 2: 60 })
    set(1, { 1: 0xffffff })
    set(2.1, { 2: 0xffffff })
    expect(budget.asked).toBe(0)
  })

  it('COLOR-08 light that swells in small steps counts as a whole', () => {
    const { set, budget } = makeGate({ 1: 1000 }, PHOSPHORS.amber)
    set(0, { 1: 0x808080 })
    const before = budget.asked
    for (let step = 1; step <= 40; step += 1) set(step / 60, { 1: 0x808080 + step * 0x030303 })
    expect(budget.asked - before).toBeGreaterThan(1)
    expect(budget.asked - before).toBeLessThan(20)
  })

  it('COLOR-08 colours alike in light are free, except red ones, which are the most dangerous', () => {
    const { set, budget } = makeGate({ 1: 1000 })
    set(0, { 1: 0x808080 })
    budget.asked = 0
    set(0.1, { 1: 0x838383 })
    expect(budget.asked).toBe(0)
    // Red and a grey of the same luminance.
    set(0.2, { 1: 0x7f7f7f })
    set(0.3, { 1: 0xff0000 })
    expect(budget.asked).toBe(1)
  })

  it.each(['amber', 'green', 'ice', 'p7', 'color'] as const)('COLOR-08 NFR-08 a palette turned over 50 times a second changes the light of %s at most three times', (id) => {
    const flashes = createFlashGate()
    const gate = new RecolorGate({ mayChange: (time) => flashes.allowShow(time), freeCells: () => FREE })
    const [light, dark] = [DEFAULT_PALETTE.map(() => 0xffffff), DEFAULT_PALETTE.map(() => 0)]
    let shown: Palette = DEFAULT_PALETTE
    const changes: number[] = []
    for (let frame = 0; frame < 300; frame += 1) {
      const time = frame / 60
      const wanted = Math.floor(time * 50) % 2 === 0 ? light : dark
      if (wanted === shown || !gate.allows(time, { from: shown, to: wanted, phosphor: PHOSPHORS[id], cellsIn: () => 1000 })) continue
      shown = wanted
      changes.push(time)
    }
    expect(changes.length).toBeGreaterThan(5)
    for (const from of changes) expect(changes.filter((time) => time >= from && time <= from + 1).length).toBeLessThanOrEqual(3)
  })
})
