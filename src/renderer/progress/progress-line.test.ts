import { describe, expect, it } from 'vitest'
import { CHASSIS_SIZES, FONT_SIZES } from '@shared/settings'
import { nextView } from '../app/view'
import { CHASSIS_MODES, computeLayout, smallestWindow } from '../chassis/layout'
import { STROKE_FLOATS, type VectorScene } from '../contracts/pictures'
import type { Progress } from './progress'
import { createProgressLine, GLIDE_SECONDS, type ProgressLineView } from './progress-line'

const VIEW: ProgressLineView = { width: 1000, scale: 1, originX: 50, still: false }
const LENGTH = VIEW.width - 2 * VIEW.originX

interface Piece { readonly from: number; readonly to: number; readonly y: number; readonly width: number; readonly light: number }

/** The strokes, without the faint line that is always there. */
function piecesOf(drawing: VectorScene | null): readonly Piece[] {
  if (drawing === null) return []
  return Array.from({ length: drawing.count }, (_, index) => {
    const [x0 = 0, y = 0, x1 = 0, , width = 0, light = 0] = drawing.strokes.subarray(index * STROKE_FLOATS, (index + 1) * STROKE_FLOATS)
    return { from: x0, to: x1, y, width, light }
  })
}
const bright = (drawing: VectorScene | null): readonly Piece[] => piecesOf(drawing).filter(({ light }) => light > 0.4)
const share = ({ to }: { readonly to: number }): number => (to - VIEW.originX) / LENGTH
const value = (percent: number): Progress => ({ state: 'value', value: percent })
/** What tells the states apart when all have the same colour. */
const shape = (drawing: VectorScene | null): string => {
  const lit = bright(drawing)
  return `${lit.length > 4 ? 'many' : 'few'} ${Math.max(...lit.map(({ light }) => light)).toFixed(1)} ${Math.min(...lit.map(({ from }) => from)).toFixed(0)}`
}

describe('createProgressLine TERM-13', () => {
  it('draws nothing without progress', () => {
    const line = createProgressLine()
    expect(line.frame(0, 'a', null, VIEW)).toBeNull()
    expect(line.nextChange(0)).toBe(Infinity)
  })

  it('draws a value as the lit part of a line between the edges of the text', () => {
    const line = createProgressLine()
    const drawing = line.frame(0, 'a', value(25), VIEW)
    const all = piecesOf(drawing)
    expect(Math.min(...all.map(({ from }) => from))).toBe(VIEW.originX)
    expect(Math.max(...all.map(({ to }) => to))).toBe(VIEW.width - VIEW.originX)
    expect(Math.max(...bright(drawing).map(share))).toBeCloseTo(0.25)
    expect(line.nextChange(0)).toBe(Infinity)
  })

  it('has something to show at 0 and is full at 100', () => {
    const line = createProgressLine()
    expect(Math.max(...bright(line.frame(0, 'a', value(0), VIEW)).map(share))).toBeCloseTo(0)
    expect(Math.max(...bright(line.frame(0, 'b', value(100), VIEW)).map(share))).toBeCloseTo(1)
  })

  it('glides from one value to the next', () => {
    const line = createProgressLine()
    line.frame(10, 'a', value(20), VIEW)
    const next = value(60)
    const at = (t: number): number => Math.max(...bright(line.frame(t, 'a', next, VIEW)).map(share))
    expect(at(11)).toBeCloseTo(0.2)
    expect(line.nextChange(11)).toBeLessThan(11 + 1 / 25)
    expect(at(11 + GLIDE_SECONDS / 2)).toBeCloseTo(0.4, 1)
    expect(at(11 + GLIDE_SECONDS)).toBeCloseTo(0.6)
    expect(line.nextChange(11 + GLIDE_SECONDS)).toBe(Infinity)
  })

  it('jumps in another channel, and with reduced motion or no effects', () => {
    const line = createProgressLine()
    line.frame(10, 'a', value(20), VIEW)
    expect(Math.max(...bright(line.frame(11, 'b', value(60), VIEW)).map(share))).toBeCloseTo(0.6)
    expect(Math.max(...bright(line.frame(12, 'b', value(80), { ...VIEW, still: true })).map(share))).toBeCloseTo(0.8)
    expect(line.nextChange(12)).toBe(Infinity)
  })

  it('keeps moving for the unknown, slowly and within the line, and never jumps', () => {
    const line = createProgressLine()
    const unknown: Progress = { state: 'unknown', value: null }
    let last: number | null = null
    let furthest = 0
    for (let t = 0; t < 10; t += 1 / 30) {
      const [piece] = bright(line.frame(t, 'a', unknown, VIEW))
      if (piece === undefined) throw new Error('Nothing is lit')
      expect(piece.from).toBeGreaterThanOrEqual(VIEW.originX)
      expect(piece.to).toBeLessThanOrEqual(VIEW.width - VIEW.originX)
      if (last !== null) expect(Math.abs(piece.from - last)).toBeLessThan(LENGTH / 10)
      last = piece.from
      furthest = Math.max(furthest, share(piece))
      expect(line.nextChange(t)).toBeGreaterThan(t)
      expect(line.nextChange(t)).toBeLessThanOrEqual(t + 1 / 30)
    }
    expect(furthest).toBeGreaterThan(0.98)
  })

  it('shows the unknown without movement when nothing may move: a piece that touches neither end', () => {
    const line = createProgressLine()
    const still = { ...VIEW, still: true }
    const unknown: Progress = { state: 'unknown', value: null }
    const drawing = line.frame(0, 'a', unknown, still)
    const revision = drawing?.revision
    const [piece] = bright(drawing)
    expect(piece?.from).toBeGreaterThan(VIEW.originX + LENGTH / 5)
    expect(share(piece ?? { to: 0 })).toBeLessThan(0.8)
    expect(line.nextChange(0)).toBe(Infinity)
    expect(line.frame(7, 'a', unknown, still)?.revision).toBe(revision)
  })

  it.each([false, true])('has another shape for each state, without any colour, still: %s', (still) => {
    const shapes = (['value', 'error', 'unknown', 'paused'] as const).map((state) =>
      shape(createProgressLine().frame(1, 'a', { state, value: state === 'unknown' ? null : 50 }, { ...VIEW, still })))
    expect(new Set(shapes).size).toBe(4)
  })

  it('an error and a pause do not blink', () => {
    const line = createProgressLine()
    for (const state of ['error', 'paused'] as const) {
      line.frame(0, state, { state, value: 40 }, VIEW)
      expect(line.nextChange(0), state).toBe(Infinity)
    }
  })

  it('an error without a value has the whole line', () => {
    const drawing = createProgressLine().frame(0, 'a', { state: 'error', value: null }, VIEW)
    expect(Math.max(...bright(drawing).map(share))).toBeGreaterThan(0.95)
  })

  it('is drawn anew when the monitor has another size, and only then', () => {
    const line = createProgressLine()
    const progress = value(50)
    const revision = line.frame(0, 'a', progress, VIEW)?.revision
    expect(line.frame(1, 'a', progress, { ...VIEW })?.revision).toBe(revision)
    expect(line.frame(1, 'a', progress, { ...VIEW, width: 800 })?.revision).not.toBe(revision)
  })

  it('covers no text, whatever the size of the letters and the form of the monitor', () => {
    const states: readonly Progress[] = [value(100), { state: 'error', value: null }, { state: 'unknown', value: null }, { state: 'paused', value: 100 }]
    for (const mode of CHASSIS_MODES) {
      for (const size of CHASSIS_SIZES) {
        for (const window of [smallestWindow({ mode, size }), { width: 1470, height: 956 }]) {
          if (computeLayout(window, { mode, size }).screen.width <= 0) continue
          for (const fontSize of FONT_SIZES) {
            for (const dpr of [1, 2]) {
              const { layout, metrics } = nextView(null, window, dpr, fontSize, { mode, size })
              const view = { width: layout.screen.width, scale: layout.scale, originX: metrics.originX, still: true }
              for (const progress of states) {
                for (const { y, width } of piecesOf(createProgressLine().frame(0, 'a', progress, view))) {
                  // The glow of the line needs a little room, too.
                  expect(y + width / 2, `${mode} ${size} ${fontSize}`).toBeLessThan(metrics.originY - 4 * layout.scale)
                  expect(y - width / 2).toBeGreaterThan(8 * layout.scale)
                }
              }
            }
          }
        }
      }
    }
  })
})
