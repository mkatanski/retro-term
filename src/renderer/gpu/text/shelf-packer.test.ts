import { describe, expect, it } from 'vitest'
import { ShelfPacker, type Slot } from './shelf-packer'

const SIZE = 128

/** Repeatable sizes between 4 and 35. */
const sizes = Array.from({ length: 400 }, (_, index) => ({ width: 4 + ((index * 7919) % 32), height: 4 + ((index * 104729) % 32) }))

describe('ShelfPacker', () => {
  it('places rectangles inside the page without overlap', () => {
    const packer = new ShelfPacker(SIZE)
    packer.setPages(2)
    const taken = [new Uint8Array(SIZE * SIZE), new Uint8Array(SIZE * SIZE)]
    let placed = 0
    for (const { width, height } of sizes) {
      const slot = packer.place(width, height)
      if (slot === null) continue
      placed++
      expect(slot.x + width).toBeLessThanOrEqual(SIZE)
      expect(slot.y + height).toBeLessThanOrEqual(SIZE)
      for (let y = slot.y; y < slot.y + height; y++) {
        for (let x = slot.x; x < slot.x + width; x++) {
          const page = taken[slot.page]
          expect(page?.[y * SIZE + x]).toBe(0)
          if (page) page[y * SIZE + x] = 1
        }
      }
    }
    expect(placed).toBeGreaterThan(40)
  })

  it('says so when a rectangle does not fit any more, and goes on with another page', () => {
    const packer = new ShelfPacker(64)
    packer.setPages(1)
    const fill = (): Slot[] => {
      const slots: Slot[] = []
      for (let slot = packer.place(20, 30); slot !== null; slot = packer.place(20, 30)) slots.push(slot)
      return slots
    }
    expect(fill()).toHaveLength(6)
    packer.setPages(2)
    const more = fill()
    expect(more).toHaveLength(6)
    expect(more.every(({ page }) => page === 1)).toBe(true)
  })

  it('starts over when cleared', () => {
    const packer = new ShelfPacker(32)
    packer.setPages(1)
    expect(packer.place(32, 32)).toEqual({ page: 0, x: 0, y: 0 })
    expect(packer.place(1, 1)).toBeNull()
    packer.clear()
    expect(packer.place(32, 32)).toEqual({ page: 0, x: 0, y: 0 })
  })
})
