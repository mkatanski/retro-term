import { describe, expect, it } from 'vitest'
import type { GridMetrics } from '../contracts/render'
import { createFlashGate } from '../effects/flash-gate'
import { FrameGuard, type Change } from './frame-guard'
import { LightRecord, type LightGrid } from './light-record'

const METRICS: GridMetrics = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 0, originY: 0 }
const COLS = 20
const ROWS = 15

type Pattern = (col: number, row: number) => number

const gridOf = (pattern: Pattern): LightGrid => ({
  cols: COLS, rows: ROWS, levels: Float32Array.from({ length: COLS * ROWS }, (_, cell) => pattern(cell % COLS, Math.floor(cell / COLS))),
})
const all = (level: number): Pattern => () => level

interface Options {
  readonly width?: number
  readonly height?: number
  readonly fps?: number
  readonly seconds?: number
}

/** Plays a film whose pictures are patterns of light. Returns when each of them was shown. */
function play(patternAt: (t: number) => Pattern, { width = 400, height = 300, fps = 30, seconds = 4 }: Options = {}) {
  const gate = createFlashGate()
  const guard = new FrameGuard((t, since) => (since === undefined ? gate.allowShow(t) : gate.goesOn(since, t)))
  const record = new LightRecord()
  const shown: { readonly t: number; readonly grid: LightGrid }[] = [{ t: 0, grid: gridOf(patternAt(0)) }]
  let refused = 0
  for (let frame = 1; frame < seconds * fps; frame += 1) {
    const t = frame / fps
    const next = gridOf(patternAt(t))
    const pieces = [{ col: 0, row: 0, cols: COLS, rows: ROWS, x: 0, y: 0, width, height }]
    guard.begin(t, METRICS, pieces)
    if (guard.may(t, [{ record, shown: () => shown.at(-1)?.grid ?? next, next: () => next, cols: COLS, rows: ROWS, pieces }])) shown.push({ t, grid: next })
    else refused += 1
  }
  /** Most rises by a tenth of any one cell within any second. */
  const flashesOf = (cell: number): number => {
    const times: number[] = []
    let [low, high, isUp] = [2, 0, false]
    for (const { t, grid } of shown) {
      const level = grid.levels[cell] ?? 0
      if (!isUp && level >= low + 0.1) {
        times.push(t)
        ;[isUp, high] = [true, level]
      } else if (isUp && level <= high - 0.1) [isUp, low] = [false, level]
      ;[low, high] = [Math.min(low, level), Math.max(high, level)]
    }
    return Math.max(0, ...times.map((from) => times.filter((time) => time >= from && time < from + 1).length))
  }
  const counts = Array.from({ length: COLS * ROWS }, (_, cell) => flashesOf(cell)).sort((a, b) => a - b)
  const [flashes = 0, usual = 0] = [counts.at(-1), counts.at(counts.length / 2)]
  return { shown, refused, flashes, usual }
}

describe('FrameGuard (NFR-08)', () => {
  it('lets a film that hardly changes its light play as it is', () => {
    expect(play((t) => all(0.5 + 0.04 * Math.sin(t * 40))).refused).toBe(0)
  })

  it.each([5, 10, 12.5, 15])('holds a film back that goes from black to white %d times a second', (rate) => {
    const { flashes, shown } = play((t) => all(Math.floor(t * rate * 2) % 2))
    expect(flashes).toBeGreaterThan(0)
    expect(flashes).toBeLessThanOrEqual(3)
    expect(shown.length).toBeGreaterThan(4)
  })

  it('counts the rises that come in small steps, too', () => {
    expect(play((t) => all((t * 5) % 1)).flashes).toBeLessThanOrEqual(3)
  })

  it('counts parts of the picture that take turns: the average says nothing', () => {
    const { flashes, shown } = play((t) => (col, row) => ((col >> 1) + (row >> 1) + Math.floor(t * 20)) % 2)
    expect(flashes).toBeLessThanOrEqual(3)
    expect(shown.length).toBeGreaterThan(8)
  })

  it('counts cells that light up one after the other within a moment', () => {
    expect(play((t) => (col, row) => ((t * 8 + ((col * 7 + row * 13) % 10) / 10) % 1 < 0.5 ? 1 : 0)).usual).toBeLessThanOrEqual(3)
  })

  it('counts what turns red and back while its light stays the same', () => {
    let refused = 0
    let shown = 0
    const gate = createFlashGate()
    const guard = new FrameGuard((t, since) => (since === undefined ? gate.allowShow(t) : gate.goesOn(since, t)))
    const record = new LightRecord()
    const pieces = [{ col: 0, row: 0, cols: COLS, rows: ROWS, x: 0, y: 0, width: 400, height: 300 }]
    const [teal, red] = [0, 1].map((share): LightGrid => ({ ...gridOf(all(0.2)), reds: new Float32Array(COLS * ROWS).fill(share) }))
    if (teal === undefined || red === undefined) throw new Error()
    let now = teal
    for (let frame = 1; frame < 100; frame += 1) {
      const next = now === teal ? red : teal
      guard.begin(frame / 25, METRICS, pieces)
      if (guard.may(frame / 25, [{ record, shown: () => now, next: () => next, cols: COLS, rows: ROWS, pieces }])) {
        now = next
        shown += 1
      } else refused += 1
    }
    expect(refused).toBeGreaterThan(50)
    // Four seconds, and each flash is a change there and one back.
    expect(shown).toBeLessThanOrEqual(24)
    expect(shown).toBeGreaterThan(8)
  })

  it('leaves small pictures and small parts of large ones alone', () => {
    const blink = (t: number): number => Math.floor(t * 20) % 2
    expect(play((t) => all(blink(t)), { width: 130, height: 130 }).refused).toBe(0)
    expect(play((t) => (col, row) => (col < 6 && row < 7 ? blink(t) : 0)).refused).toBe(0)
  })

  it('leaves what moves alone: a bright thing that crosses the picture', () => {
    const { refused } = play((t) => (col, row) => (Math.abs(col - ((t * 12) % 30)) < 3 && Math.abs(row - 7) < 4 ? 1 : 0.1))
    expect(refused).toBe(0)
  })

  it('leaves two cuts a second alone, and shows the rest of a scene after a flash at once', () => {
    expect(play((t) => all(Math.floor(t * 2) % 2 === 0 ? 0.1 : 0.7)).refused).toBe(0)
    const { refused } = play((t) => (col) => (t > 1 && t < 1.2 ? Math.min(1, (t - 1) * 5) * (col / COLS) : t >= 1.2 ? col / COLS : 0))
    expect(refused).toBe(0)
  })

  const [dark, light] = [gridOf(all(0)), gridOf(all(1))]
  const at = (x: number, width: number, height: number): Change =>
    ({ record: new LightRecord(), shown: () => dark, next: () => light, cols: COLS, rows: ROWS, pieces: [{ col: 0, row: 0, cols: COLS, rows: ROWS, x, y: 0, width, height }] })

  it('does not count what goes on where nobody sees it', () => {
    const guard = new FrameGuard(() => false)
    const may = (x: number): boolean => {
      const change = at(x, 400, 300)
      guard.begin(1, METRICS, change.pieces)
      return guard.may(1, [change])
    }
    expect([may(0), may(-390), may(5000)]).toEqual([false, true, true])
  })

  it('counts all pictures of the screen together', () => {
    const guard = new FrameGuard(() => false)
    const changes = [0, 90, 180].map((x) => at(x, 90, 90))
    const may = (t: number, change: Change): boolean => {
      guard.begin(t, METRICS, changes.flatMap(({ pieces }) => pieces))
      return guard.may(t, [change])
    }
    const [first, second, third] = changes
    if (first === undefined || second === undefined || third === undefined) throw new Error()
    expect([may(1, first), may(1.01, second), may(1.02, third), may(1.5, third)]).toEqual([true, true, false, true])
  })

  it('does not measure what is too small to flash, and begins anew when it no longer is', () => {
    const guard = new FrameGuard(() => false)
    const never = (): LightGrid => { throw new Error('This costs something') }
    const small = at(0, 100, 100)
    guard.begin(1, METRICS, small.pieces)
    expect(guard.may(1, [{ ...small, shown: never, next: never }])).toBe(true)
    const large = { ...at(0, 400, 300), record: small.record }
    guard.begin(2, METRICS, large.pieces)
    expect(guard.may(2, [{ ...large, shown: () => light, next: () => light }])).toBe(true)
    expect(guard.may(3, [{ ...large, shown: () => light, next: () => dark }])).toBe(true)
    expect(guard.may(4, [large])).toBe(false)
    guard.begin(5, METRICS, small.pieces)
    expect(guard.may(5, [{ ...small, shown: never, next: never }])).toBe(true)
    guard.begin(6, METRICS, large.pieces)
    expect(guard.may(6, [{ ...large, shown: () => light, next: () => light }])).toBe(true)
  })
})
