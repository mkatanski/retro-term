import { describe, expect, it } from 'vitest'
import { fileFrame, kittyFrame, naturalFrame, parseLength, type FileSize } from './picture-frame'

/** 80 x 24 cells of 10 x 20 device px. */
const SCREEN = { cols: 80, rows: 24, cell: { width: 10, height: 20 } }
const AUTO: FileSize = { width: { unit: 'auto' }, height: { unit: 'auto' }, keepsShape: true }

describe('parseLength (IMG-01)', () => {
  it('reads cells, pixels, percent and auto', () => {
    expect(parseLength('10')).toEqual({ unit: 'cells', value: 10 })
    expect(parseLength('10px')).toEqual({ unit: 'px', value: 10 })
    expect(parseLength('50%')).toEqual({ unit: 'percent', value: 50 })
    expect(parseLength('auto')).toEqual({ unit: 'auto' })
  })

  it('treats nonsense as auto', () => {
    for (const text of [undefined, '', '0', '-5', '1e9', 'px', '%', '12em', 'NaN']) expect(parseLength(text)).toEqual({ unit: 'auto' })
  })
})

describe('fileFrame: iTerm2 pictures (IMG-01)', () => {
  it('shows a small picture pixel by pixel', () => {
    expect(fileFrame({ width: 95, height: 50 }, AUTO, SCREEN)).toEqual({ cols: 10, rows: 3, left: 0, top: 0, width: 9.5, height: 2.5 })
  })

  it('shrinks a large picture until the whole of it and the prompt below fit on the screen', () => {
    expect(fileFrame({ width: 4000, height: 1000 }, AUTO, SCREEN)).toMatchObject({ cols: 80, rows: 10, width: 80, height: 10 })
    expect(fileFrame({ width: 1000, height: 4000 }, AUTO, SCREEN)).toMatchObject({ cols: 12, rows: 23, width: 11.5, height: 23 })
  })

  it('takes one side from the other', () => {
    expect(fileFrame({ width: 100, height: 50 }, { ...AUTO, width: { unit: 'cells', value: 40 } }, SCREEN)).toMatchObject({ width: 40, height: 10 })
    expect(fileFrame({ width: 100, height: 50 }, { ...AUTO, height: { unit: 'cells', value: 5 } }, SCREEN)).toMatchObject({ width: 20, height: 5 })
    expect(fileFrame({ width: 100, height: 50 }, { ...AUTO, width: { unit: 'percent', value: 50 } }, SCREEN)).toMatchObject({ width: 40, height: 10 })
    expect(fileFrame({ width: 100, height: 50 }, { ...AUTO, width: { unit: 'px', value: 200 } }, SCREEN)).toMatchObject({ width: 20, height: 5 })
  })

  it('fits a picture into a box, or stretches it when asked to', () => {
    const box: FileSize = { width: { unit: 'cells', value: 40 }, height: { unit: 'cells', value: 5 }, keepsShape: true }
    expect(fileFrame({ width: 100, height: 100 }, box, SCREEN)).toEqual({ cols: 40, rows: 5, left: 0, top: 0, width: 10, height: 5 })
    expect(fileFrame({ width: 100, height: 100 }, { ...box, keepsShape: false }, SCREEN)).toEqual({ cols: 40, rows: 5, left: 0, top: 0, width: 40, height: 5 })
  })

  it('is never wider than the screen and never absurdly high', () => {
    expect(fileFrame({ width: 100, height: 100 }, { ...AUTO, width: { unit: 'cells', value: 160 } }, SCREEN)).toMatchObject({ cols: 80, rows: 40 })
    const high = fileFrame({ width: 1, height: 4096 }, { ...AUTO, width: { unit: 'cells', value: 80 } }, SCREEN)
    expect(high.rows).toBeLessThanOrEqual(512)
    expect(high.width / high.height).toBeCloseTo((1 / 4096) * 2, 5)
  })
})

describe('naturalFrame: sixel (IMG-01)', () => {
  it('takes as many cells as the pixels cover', () => {
    expect(naturalFrame({ width: 101, height: 40 }, SCREEN)).toEqual({ cols: 11, rows: 2, left: 0, top: 0, width: 10.1, height: 2 })
    expect(naturalFrame({ width: 1, height: 1 }, SCREEN)).toMatchObject({ cols: 1, rows: 1 })
  })

  it('leaves what is too wide to be cut off at the edge', () => {
    expect(naturalFrame({ width: 4000, height: 20 }, SCREEN)).toMatchObject({ cols: 400, width: 400, rows: 1 })
  })
})

describe('kittyFrame (IMG-01)', () => {
  const size = { width: 100, height: 100 }

  it('shows pixels as they are, or scales to the cells asked for', () => {
    expect(kittyFrame(size, { cols: 0, rows: 0, x: 0, y: 0 }, SCREEN)).toEqual({ cols: 10, rows: 5, left: 0, top: 0, width: 10, height: 5 })
    expect(kittyFrame(size, { cols: 20, rows: 0, x: 0, y: 0 }, SCREEN)).toMatchObject({ cols: 20, rows: 10, width: 20, height: 10 })
    expect(kittyFrame(size, { cols: 0, rows: 4, x: 0, y: 0 }, SCREEN)).toMatchObject({ cols: 8, rows: 4, width: 8, height: 4 })
    expect(kittyFrame(size, { cols: 7, rows: 9, x: 0, y: 0 }, SCREEN)).toMatchObject({ cols: 7, rows: 9, width: 7, height: 9 })
  })

  it('starts inside the first cell when asked to', () => {
    expect(kittyFrame(size, { cols: 0, rows: 0, x: 5, y: 10 }, SCREEN)).toEqual({ cols: 11, rows: 6, left: 0.5, top: 0.5, width: 10, height: 5 })
    expect(kittyFrame(size, { cols: 0, rows: 0, x: 500, y: 1000 }, SCREEN)).toMatchObject({ left: 0.9, top: 0.95 })
  })
})
