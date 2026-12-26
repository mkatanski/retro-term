import { describe, expect, it, vi } from 'vitest'
import type { MeasureLight } from './frame-light'
import { LightBook } from './light-book'
import { FakeBitmap } from './testing'

const VIEW = { source: { x: 0, y: 0, width: 100, height: 100 }, cols: 4, rows: 2 }
const image = (id: number, bitmap: ImageBitmap | null = new FakeBitmap(100, 100)) => ({ id, width: 100, height: 100, bitmap, lost: false, retain: () => undefined, release: () => undefined })

function setup() {
  const measure = vi.fn<MeasureLight>((_, { cols, rows }) => ({ cols, rows, levels: new Float32Array(cols * rows).fill(0.5) }))
  const book = new LightBook(measure)
  book.begin(true)
  return { measure, book }
}

describe('LightBook (NFR-08)', () => {
  it('looks at a picture once for each view and kind of tube', () => {
    const { measure, book } = setup()
    const first = book.of(image(1), VIEW)
    expect(book.of(image(1), VIEW)).toBe(first)
    expect(measure).toHaveBeenCalledTimes(1)
    book.of(image(1), { ...VIEW, cols: 5 })
    book.of(image(1), { ...VIEW, source: { ...VIEW.source, x: 1 } })
    book.of(image(2), VIEW)
    book.begin(false)
    book.of(image(1), VIEW)
    expect(measure).toHaveBeenCalledTimes(5)
    expect(measure.mock.lastCall?.[1].isMonochrome).toBe(false)
  })

  it('takes one that is gone for dark', () => {
    const { measure, book } = setup()
    expect(book.of(image(1, null), VIEW).levels).toEqual(new Float32Array(8))
    expect(measure).not.toHaveBeenCalled()
  })

  it('NFR-09: looks at fewer pixels of each the more there are in one frame, and at some of all', () => {
    const { measure, book } = setup()
    for (let id = 0; id < 50; id += 1) book.of(image(id), VIEW)
    const samples = measure.mock.calls.map(([, request]) => request.samples)
    expect(samples[0]).toBe(160_000)
    expect(samples.reduce((sum, count) => sum + count, 0)).toBeLessThan(700_000)
    expect(Math.min(...samples)).toBeGreaterThan(4_000)
    book.begin(true)
    book.of(image(99), VIEW)
    expect(measure.mock.lastCall?.[1].samples).toBe(160_000)
  })

  it('NFR-09: forgets what has not been needed for longest', () => {
    const { measure, book } = setup()
    const large = { ...VIEW, cols: 96, rows: 64 }
    for (let id = 0; id < 170; id += 1) book.of(image(id), large)
    // The newest is asked for again, so it stays.
    book.of(image(169), large)
    expect(measure).toHaveBeenCalledTimes(170)
    for (let id = 170; id < 330; id += 1) {
      book.of(image(id), large)
      book.of(image(169), large)
    }
    expect(measure).toHaveBeenCalledTimes(330)
    book.of(image(0), large)
    expect(measure).toHaveBeenCalledTimes(331)
  })
})
