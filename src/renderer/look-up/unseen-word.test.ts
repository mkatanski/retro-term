// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { cellToPoint, type ScreenGeometry } from '../input'
import type { PlacedWord } from './look-at'
import { createUnseenWord, placeOf } from './unseen-word'

const flat: ScreenGeometry = {
  layout: computeLayout({ width: 1280, height: 960 }),
  metrics: { cols: 40, rows: 20, cellWidth: 20, cellHeight: 32, originX: 40, originY: 40 }, curvature: 0, sag: 0,
}
const word: PlacedWord = { text: 'word', row: 3, from: 5, to: 9, cells: 4 }

describe('placeOf', () => {
  it('APP-16 a word stands on its cells', () => {
    const { screen } = flat.layout
    expect(placeOf(word, flat)).toEqual({ left: screen.x + 140, top: screen.y + 136, width: 80, height: 32, whole: 80 })
  })

  it('APP-16 a word that wraps keeps to the cells of its row', () => {
    expect(placeOf({ ...word, cells: 12 }, flat)).toMatchObject({ width: 80, whole: 240 })
  })

  it('APP-16 follows the curvature of the glass', () => {
    const curved = { ...flat, curvature: 0.05 }
    const corner: PlacedWord = { text: 'word', row: 0, from: 0, to: 4, cells: 4 }
    const { left, top, width, height } = placeOf(corner, curved)
    for (const col of [0, 3]) {
      const { x, y } = cellToPoint({ row: 0, col }, curved)
      expect(x).toBeGreaterThan(left)
      expect(x).toBeLessThan(left + width)
      expect(Math.abs(y - (top + height / 2))).toBeLessThan(6)
    }
  })
})

describe('createUnseenWord', () => {
  let root: HTMLElement
  beforeEach(() => {
    root = document.createElement('div')
    document.body.replaceChildren(root)
  })

  it('APP-16 is there for macOS, but neither to be seen nor to be read out', () => {
    const unseen = createUnseenWord(root)
    unseen.place({ word, geometry: flat })
    expect(root.textContent).toBe('word')
    const [box] = root.children
    if (!(box instanceof HTMLElement)) throw new Error('There is no box')
    expect(box.getAttribute('aria-hidden')).toBe('true')
    expect(box.style).toMatchObject({ opacity: '0', color: 'transparent', overflow: 'hidden', left: `${flat.layout.screen.x + 140}px`, width: '80px' })
  })

  it('APP-16 lies under the pointer only where macOS is to find it there', () => {
    createUnseenWord(root, { isUnderPointer: true })
    createUnseenWord(root)
    expect([...root.children].map((box) => (box instanceof HTMLElement ? box.style.pointerEvents : null))).toEqual(['auto', 'none'])
  })

  it('APP-16 goes without a trace', () => {
    const unseen = createUnseenWord(root)
    unseen.place({ word, geometry: flat })
    unseen.place(null)
    expect(root.textContent).toBe('')
    expect(root.children[0]).toHaveProperty('hidden', true)
  })

  it('APP-16 can be selected, and knows whether it is', () => {
    const unseen = createUnseenWord(root)
    unseen.place({ word, geometry: flat })
    expect(unseen.isSelected).toBe(false)
    unseen.select()
    expect(document.getSelection()?.toString()).toBe('word')
    expect(unseen.isSelected).toBe(true)
    document.getSelection()?.removeAllRanges()
    expect(unseen.isSelected).toBe(false)
  })
})
