import { describe, expect, it } from 'vitest'
import { fitFallback, type InkMetrics } from './fallback-fit'
import { cellBox } from './grid-metrics'

const box = cellBox(25, 2)
/** All in em, as measured for Menlo, Hiragino and Apple Color Emoji. */
const LETTER: InkMetrics = { advance: 0.602, left: 0.03, right: 0.57, ascent: 0.76, descent: 0 }
const KANJI: InkMetrics = { advance: 1.004, left: 0.05, right: 0.96, ascent: 0.82, descent: 0.1 }
const EMOJI: InkMetrics = { advance: 1, left: -0.01, right: 1.02, ascent: 0.89, descent: 0.14 }
const BROAD: InkMetrics = { advance: 1, left: 0.02, right: 0.98, ascent: 0.8, descent: 0.1 }
const TALL: InkMetrics = { advance: 0.5, left: 0.1, right: 0.4, ascent: 1.6, descent: 0.7 }
const DEEP: InkMetrics = { advance: 0.6, left: 0, right: 0.6, ascent: 0.1, descent: 0.6 }

function inkRect(ink: InkMetrics, cells: 1 | 2) {
  const { fontSize, x, baseline, scaleX } = fitFallback(ink, box, cells)
  return {
    left: x + ink.left * fontSize * scaleX, right: x + ink.right * fontSize * scaleX,
    top: baseline - ink.ascent * fontSize, bottom: baseline + ink.descent * fontSize,
  }
}

describe('fitFallback', () => {
  it('gives a letter of a normal monospace font the width of the cell and the common baseline', () => {
    const { fontSize, x, baseline, scaleX } = fitFallback(LETTER, box, 1)
    expect(fontSize * LETTER.advance).toBeCloseTo(box.width, 0)
    expect(x).toBeCloseTo(0, 0)
    expect(baseline).toBe(box.baseline)
    expect(scaleX).toBe(1)
  })

  it('gives a double-width character both cells', () => {
    const { fontSize } = fitFallback(KANJI, box, 2)
    expect(fontSize * KANJI.advance).toBeCloseTo(2 * box.width, 0)
  })

  it('TEXT-04: keeps the ink of every shape inside its cells', () => {
    for (const ink of [LETTER, KANJI, EMOJI, BROAD, TALL, DEEP]) {
      for (const cells of [1, 2] as const) {
        const { left, right, top, bottom } = inkRect(ink, cells)
        expect(left).toBeGreaterThanOrEqual(-0.01)
        expect(right).toBeLessThanOrEqual(cells * box.width + 0.01)
        expect(top).toBeGreaterThanOrEqual(-0.01)
        expect(bottom).toBeLessThanOrEqual(box.height + 0.01)
      }
    }
  })

  it('squeezes a broad symbol sideways rather than making it tiny', () => {
    const { fontSize, scaleX } = fitFallback(BROAD, box, 1)
    expect(scaleX).toBeLessThan(0.9)
    expect(scaleX).toBeGreaterThanOrEqual(0.7)
    expect(fontSize).toBeGreaterThan(box.width)
  })

  it('centres what is narrower than its cells', () => {
    const { left, right } = inkRect({ ...LETTER, advance: 0.3, left: 0, right: 0.3 }, 1)
    expect(left).toBeCloseTo(box.width - right, 5)
  })
})
