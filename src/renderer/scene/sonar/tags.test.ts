import { describe, expect, it } from 'vitest'
import type { GridMetrics } from '../../contracts/render'
import { createBoard, placeTags, type PlacedTag, type Tag, type Trace } from './tags'

const metrics = (cols: number, rows: number): GridMetrics => ({ cols, rows, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 })
/** The middle of a cell. */
const at = (col: number, row: number): { x: number; y: number } => ({ x: 30 + col * 10 + 5, y: 40 + row * 20 + 10 })
const tag = (id: string, text: string, col: number, row: number): Tag => ({ id, text, ...at(col, row) })

const overlap = (a: PlacedTag, b: PlacedTag): boolean =>
  a.row === b.row && a.col < b.col + b.text.length + 1 && b.col < a.col + a.text.length + 1

describe('RADAR-02 labels', () => {
  it('stands right of its echo, one cell away', () => {
    const [placed] = placeTags([tag('1', 'node 4312 87%', 20, 5)], createBoard(80, 20), metrics(80, 20), new Map())
    expect(placed).toMatchObject({ id: '1', col: 22, row: 5 })
  })

  it('goes to the left where the right is the edge of the screen', () => {
    const [placed] = placeTags([tag('1', 'node 4312 87%', 75, 5)], createBoard(80, 20), metrics(80, 20), new Map())
    expect(placed).toMatchObject({ col: 75 - 1 - 13, row: 5 })
  })

  it('never lets two labels touch, however close the echoes are', () => {
    const crowd = Array.from({ length: 8 }, (_, index) => tag(String(index), `process-${index} ${1000 + index} 50%`, 30 + (index % 3), 7 + (index % 2)))
    const placed = placeTags(crowd, createBoard(74, 15), metrics(74, 15), new Map())
    expect(placed).toHaveLength(8)
    for (const a of placed) {
      expect(a.col).toBeGreaterThanOrEqual(0)
      expect(a.col + a.text.length).toBeLessThanOrEqual(74)
      expect(a.row).toBeGreaterThanOrEqual(0)
      expect(a.row).toBeLessThan(15)
      for (const b of placed) if (a !== b) expect(overlap(a, b), `${a.text} / ${b.text}`).toBe(false)
    }
  })

  it('keeps away from what is taken already, and from the echoes of the other labels', () => {
    const board = createBoard(80, 20)
    board.take(22, 5, 10)
    const placed = placeTags([tag('1', 'first 1 9%', 20, 5), tag('2', 'second 2 8%', 4, 6)], board, metrics(80, 20), new Map())
    const first = placed.find((entry) => entry.id === '1')
    expect(first?.row === 5 && first.col >= 21 && first.col <= 32).toBe(false)
    for (const entry of placed) {
      const covers = (col: number, row: number): boolean => entry.row === row && col >= entry.col && col < entry.col + entry.text.length
      expect(covers(20, 5) || covers(4, 6)).toBe(false)
    }
  })

  it('stays on the side of its echo it was on, also when the echo moves', () => {
    const board = (): ReturnType<typeof createBoard> => createBoard(80, 20)
    const place = (tags: readonly Tag[], previous: ReadonlyMap<string, number>): PlacedTag[] => placeTags(tags, board(), metrics(80, 20), previous)
    const before = place([tag('1', 'node 4312 87%', 20, 5), tag('2', 'vim 77 3%', 21, 5)], new Map())
    const second = before.find((entry) => entry.id === '2')
    expect(second).toMatchObject({ col: 11, row: 5 })
    const kept = new Map(before.map((entry) => [entry.id, entry.choice]))
    expect(place([tag('2', 'vim 77 3%', 21, 5)], kept)[0]).toMatchObject({ col: 11, row: 5 })
    expect(place([tag('2', 'vim 77 3%', 22, 6)], kept)[0]).toMatchObject({ col: 12, row: 6 })
  })

  it('takes another side when the one it was on is no longer free', () => {
    const board = createBoard(80, 20)
    board.take(22, 5, 20)
    expect(placeTags([tag('1', 'node 4312 87%', 20, 5)], board, metrics(80, 20), new Map([['1', 0]]))[0]).toMatchObject({ col: 6, row: 5 })
  })

  it('keeps off the afterglow of other labels, not off its own, while there is another place', () => {
    const place = (traces: readonly Trace[], previous = new Map<string, number>()): PlacedTag | undefined =>
      placeTags([tag('1', 'node 4312 87%', 40, 5)], createBoard(80, 20), metrics(80, 20), previous, traces)[0]
    const right = { col: 45, row: 5, length: 3 }
    expect(place([{ id: '2', ...right }])).toMatchObject({ col: 40 - 1 - 13, row: 5 })
    expect(place([{ id: '2', ...right }], new Map([['1', 0]]))).toMatchObject({ col: 40 - 1 - 13, row: 5 })
    expect(place([{ id: '1', ...right }])).toMatchObject({ col: 42, row: 5 })
    expect(place([{ id: '2', ...right, row: 6 }])).toMatchObject({ col: 42, row: 5 })
    const everywhere = Array.from({ length: 20 }, (_, row) => ({ id: '2', col: 0, row, length: 80 }))
    expect(place(everywhere, new Map([['1', 1]]))).toMatchObject({ col: 40 - 1 - 13, row: 5 })
  })

  it('leaves a label out rather than breaking a rule', () => {
    expect(placeTags([tag('1', 'a very long label indeed', 2, 0)], createBoard(10, 1), metrics(10, 1), new Map())).toEqual([])
    expect(placeTags([tag('1', 'x', 0, 0)], createBoard(0, 0), metrics(0, 0), new Map())).toEqual([])
  })
})
