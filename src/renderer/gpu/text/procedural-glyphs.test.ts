import { FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createBitmap, type CoverageBitmap } from './coverage-bitmap'
import { cellBox, type CellBox } from './grid-metrics'
import { drawProceduralGlyph, isAreaGlyph } from './procedural-glyphs'

/** Every cell size the app can produce, and the largest zoom on a 3x display. */
const BOXES: readonly CellBox[] = [...[1, 2].flatMap((dpr) => FONT_SIZES.map((size) => cellBox(size, dpr))), cellBox(50, 3)]
/** Half of the light a line one px wide leaves in a pixel it crosses diagonally. */
const LIT = 80

const range = (first: number, last: number): string[] =>
  Array.from({ length: last - first + 1 }, (_, index) => String.fromCodePoint(first + index))
const BOX_DRAWING = range(0x2500, 0x257f)

function draw(char: string, box: CellBox): CoverageBitmap {
  const bitmap = drawProceduralGlyph(char, box)
  if (bitmap === null) throw new Error(`${char} is not drawn procedurally`)
  return bitmap
}

const at = ({ width, height, data }: CoverageBitmap, x: number, y: number): number =>
  x < 0 || y < 0 || x >= width || y >= height ? 0 : (data[y * width + x] ?? 0)

const column = (bitmap: CoverageBitmap, x: number): number[] => Array.from({ length: bitmap.height }, (_, y) => at(bitmap, x, y))
const row = (bitmap: CoverageBitmap, y: number): number[] => Array.from({ length: bitmap.width }, (_, x) => at(bitmap, x, y))

/** Sets glyphs side by side as the renderer does, with a dark rim of one px around them. */
function tile(lines: readonly string[], box: CellBox): CoverageBitmap {
  const cols = Math.max(...lines.map((line) => [...line].length))
  const sheet = createBitmap(cols * box.width + 2, lines.length * box.height + 2)
  lines.forEach((line, lineIndex) => {
    ;[...line].forEach((char, col) => {
      if (char === ' ') return
      const glyph = draw(char, box)
      for (let y = 0; y < glyph.height; y++) {
        const start = (1 + lineIndex * box.height + y) * sheet.width + 1 + col * box.width
        sheet.data.set(glyph.data.subarray(y * glyph.width, (y + 1) * glyph.width), start)
      }
    })
  })
  return sheet
}

/** Number of separate areas. Lit pixels also connect diagonally, dark ones do not, so a thin slanted line still divides. */
function countAreas(bitmap: CoverageBitmap, lit: boolean): number {
  const { width, height, data } = bitmap
  const belongs = (index: number): boolean => (data[index] ?? 0) >= LIT === lit
  const seen = new Uint8Array(width * height)
  let areas = 0
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] === 1 || !belongs(start)) continue
    areas++
    const queue = [start]
    seen[start] = 1
    for (let index = queue.pop(); index !== undefined; index = queue.pop()) {
      const x = index % width
      const sides = [index - width, index, index + width].flatMap((middle) => [x > 0 ? middle - 1 : -1, middle, x < width - 1 ? middle + 1 : -1])
      const neighbours = lit ? sides : [sides[1], sides[3], sides[5], sides[7]]
      for (const next of neighbours) {
        if (next === undefined || next < 0 || next >= seen.length || seen[next] === 1 || !belongs(next)) continue
        seen[next] = 1
        queue.push(next)
      }
    }
  }
  return areas
}

describe('drawProceduralGlyph', () => {
  it('TEXT-03: draws box drawing, blocks, braille and Powerline at exactly the cell size', () => {
    const chars = [...BOX_DRAWING, ...range(0x2580, 0x259f), ...range(0x2801, 0x28ff), ...range(0xe0b0, 0xe0b3)]
    for (const box of BOXES) {
      for (const char of chars) {
        const { width, height, data } = draw(char, box)
        expect([width, height]).toEqual([box.width, box.height])
        expect(data.some((coverage) => coverage > 0), char).toBe(true)
      }
    }
  })

  it('leaves letters, symbols and clusters to the fonts', () => {
    for (const char of ['a', '●', '\u{e0a0}', '─\u0301', '']) expect(drawProceduralGlyph(char, cellBox(25, 2))).toBeNull()
  })

  it('TEXT-03: every line that reaches a cell edge meets the light, heavy or double line beyond it', () => {
    const dashedOrSlanted = new Set([...range(0x2504, 0x250b), ...range(0x254c, 0x254f), '╱', '╲', '╳'])
    for (const box of BOXES) {
      const across = ['─', '━', '═'].map((char) => column(draw(char, box), 0).join())
      const upright = ['│', '┃', '║'].map((char) => row(draw(char, box), 0).join())
      const none = [new Array(box.height).fill(0).join(), new Array(box.width).fill(0).join()] as const
      for (const char of BOX_DRAWING.filter((other) => !dashedOrSlanted.has(other))) {
        const glyph = draw(char, box)
        for (const x of [0, box.width - 1]) expect([none[0], ...across], `${char} at x ${x}`).toContain(column(glyph, x).join())
        for (const y of [0, box.height - 1]) expect([none[1], ...upright], `${char} at y ${y}`).toContain(row(glyph, y).join())
      }
    }
  })

  it.each([
    ['light', ['┌─┬─┐', '│ │ │', '├─┼─┤', '│ │ │', '└─┴─┘']],
    ['heavy', ['┏━┳━┓', '┃ ┃ ┃', '┣━╋━┫', '┃ ┃ ┃', '┗━┻━┛']],
    ['mixed', ['┍━┯━┑', '│ │ │', '┝━┿━┥', '│ │ │', '┕━┷━┙']],
    ['rounded', ['╭─┬─╮', '│ │ │', '├─┼─┤', '│ │ │', '╰─┴─╯']],
  ])('TEXT-03: a %s table is one unbroken line around four closed fields at any size', (_, lines) => {
    for (const box of BOXES) {
      const sheet = tile(lines, box)
      expect(countAreas(sheet, true)).toBe(1)
      expect(countAreas(sheet, false)).toBe(5)
    }
  })

  it('TEXT-03: a double table has an outer frame and four inner ones, never touching, from 2 px per font pixel on', () => {
    for (const box of BOXES.filter(({ pixel }) => pixel >= 2)) {
      const sheet = tile(['╔═╦═╗', '║ ║ ║', '╠═╬═╣', '║ ║ ║', '╚═╩═╝'], box)
      expect(countAreas(sheet, true)).toBe(5)
    }
  })

  it('joins single lines to double ones', () => {
    for (const box of BOXES.filter(({ pixel }) => pixel >= 2)) {
      expect(countAreas(tile(['╓─╖', '║ ║', '╙─╜'], box), true)).toBe(1)
      expect(countAreas(tile(['╒═╕', '│ │', '╘═╛'], box), true)).toBe(1)
      expect(countAreas(tile(['╟─╢'], box), true)).toBe(3)
      expect(countAreas(tile(['╫', '╫'], box), true)).toBe(1)
    }
  })

  it('TEXT-03: a field of full blocks has no seam', () => {
    for (const box of BOXES) {
      const sheet = tile(['██', '██'], box)
      const lit = sheet.data.filter((coverage) => coverage === 255).length
      expect(lit).toBe(4 * box.width * box.height)
    }
  })

  it('splits halves and quadrants without gap or overlap', () => {
    for (const box of BOXES) {
      for (const [a, b] of [['▀', '▄'], ['▌', '▐'], ['▚', '▞'], ['▘', '▟'], ['▝', '▙'], ['▖', '▜'], ['▗', '▛']] as const) {
        const [first, second] = [draw(a, box), draw(b, box)]
        expect(first.data.every((coverage, index) => coverage + (second.data[index] ?? 0) === 255), `${a}${b}`).toBe(true)
      }
    }
  })

  it('grows the eighth blocks in steps from left and bottom', () => {
    const light = (char: string): number => draw(char, cellBox(25, 2)).data.reduce((sum, coverage) => sum + coverage, 0)
    for (const steps of [' ▁▂▃▄▅▆▇█', ' ▏▎▍▌▋▊▉█']) {
      const amounts = [...steps].slice(1).map(light)
      amounts.forEach((amount, index) => { expect(amount).toBeGreaterThan(amounts[index - 1] ?? 0) })
    }
  })

  it('shades cells evenly, so they tile without a pattern break', () => {
    const levels = ['░', '▒', '▓'].map((char) => new Set(draw(char, cellBox(25, 2)).data))
    expect(levels.map((level) => [...level])).toEqual([[64], [128], [191]])
  })

  it('puts braille dots on an even grid that continues in the next cell', () => {
    const box = cellBox(25, 2)
    expect(countAreas(tile(['⣿⣿', '⣿⣿'], box), true)).toBe(32)
    const centre = (char: string): [number, number] => {
      const { width, data } = draw(char, box)
      const lit = [...data.keys()].filter((index) => data[index] !== 0)
      const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length
      return [mean(lit.map((index) => index % width)), mean(lit.map((index) => Math.floor(index / width)))]
    }
    const [first, right, below] = [centre('⠁'), centre('⠈'), centre('⠂')]
    expect(right[0] - first[0]).toBeCloseTo(box.width / 2, 0)
    expect(below[1] - first[1]).toBeCloseTo(box.height / 4, 0)
    expect(draw('⠿', box).data.filter((v) => v > 0).length).toBe(6 * draw('⠁', box).data.filter((v) => v > 0).length)
    expect(draw('⠀', box).data.every((v) => v === 0)).toBe(true)
  })

  it('points the Powerline arrows the right way and fills them up to the edge they grow from', () => {
    const box = cellBox(25, 2)
    const middle = Math.floor(box.height / 2)
    expect(at(draw('\u{e0b0}', box), 0, middle)).toBe(255)
    expect(at(draw('\u{e0b0}', box), box.width - 1, 2)).toBe(0)
    expect(at(draw('\u{e0b2}', box), box.width - 1, middle)).toBe(255)
    expect(at(draw('\u{e0b2}', box), 0, 2)).toBe(0)
    expect(at(draw('\u{e0b1}', box), 1, middle)).toBe(0)
  })
})

describe('isAreaGlyph', () => {
  it('knows the shapes that must match a neighbouring background', () => {
    expect(['█', '▌', '░', '\u{e0b0}', '\u{e0b2}'].every(isAreaGlyph)).toBe(true)
    expect(['a', '─', '⣿', ''].some(isAreaGlyph)).toBe(false)
  })
})
