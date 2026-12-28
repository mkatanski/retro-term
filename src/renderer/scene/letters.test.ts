import { PHOSPHOR_IDS, type PhosphorId } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { PHOSPHORS } from '../gpu/phosphor'
import { resolveCellColors } from '../gpu/text/cell-colors'
import { luminance } from '../gpu/text/color-space'
import { TerminalLight, blank, columnOf, copyGrid, glowing, makeFaint, splitText, textCells, writeRun, type Run } from './letters'

const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg
const EVERYWHERE = { left: 0, top: 0, right: 10, bottom: 2 }
const run = (col: number, row: number, text: string, flags = 0): Run => ({ col, row, cells: splitText(text), flags })
const line = ({ chars, cols }: CellGrid, row = 0): string => chars.slice(row * cols, (row + 1) * cols).map((char) => char || '.').join('')

const terminal = new TerminalLight()
/** How bright a cell of the terminal is on average. */
const glowOfCell = (grid: CellGrid, cell: number, phosphor: PhosphorId = 'p7'): number => {
  const light = { ink: 0, paper: 0, cover: 0 }
  terminal.begin(phosphor)
  terminal.read(grid, cell, light)
  return light.cover * light.ink + (1 - light.cover) * light.paper
}

describe('SCENE-01 letters of a scene', () => {
  it('takes one cell a letter, two for wide ones, and puts marks on the letter before', () => {
    expect(splitText('ab c')).toEqual([{ char: 'a', flags: 0 }, { char: 'b', flags: 0 }, { char: '', flags: 0 }, { char: 'c', flags: 0 }])
    expect(splitText('日x')).toEqual([{ char: '日', flags: CellFlag.Wide }, { char: '', flags: CellFlag.WideTail }, { char: 'x', flags: 0 }])
    expect(splitText('e\u0301x').map(({ char }) => char)).toEqual(['e\u0301', 'x'])
    expect(splitText('\u0301x').map(({ char }) => char)).toEqual(['x'])
    // Characters that turn the direction of writing or join others have no light of their own.
    expect(splitText('a\u202eb\u200d').map(({ char }) => char)).toEqual(['a', 'b'])
    expect(['', 'node 4312', 'ąćę', '日本', 'e\u0301'].map(textCells)).toEqual([0, 9, 3, 4, 1])
  })

  it('TEXT-08 writes an emoji of several characters as one, as the terminal does', () => {
    const one = (char: string) => [{ char, flags: CellFlag.Wide }, { char: '', flags: CellFlag.WideTail }]
    for (const sign of ['\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', '\u{1f1f5}\u{1f1f1}', '\u{1f44d}\u{1f3fd}', '\u2764\ufe0f', '1\ufe0f\u20e3', '\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}']) {
      expect(splitText(sign)).toEqual(one(sign))
      expect(splitText(`${sign}${sign}x`)).toEqual([...one(sign), ...one(sign), { char: 'x', flags: 0 }])
    }
    expect(splitText('\u{1f468}\u200d')).toEqual(one('\u{1f468}'))
    expect(splitText('a\u200d\u{1f468}')).toEqual([{ char: 'a', flags: 0 }, ...one('\u{1f468}')])
  })

  it('NFR-09 does not let a letter carry marks without end', () => {
    const [letter] = splitText(`a${'\u0301'.repeat(250)}`)
    expect(letter?.char.length).toBeLessThanOrEqual(64)
    const [emoji] = splitText('\u{1f469}\u200d'.repeat(100))
    expect(emoji?.char.length).toBeLessThanOrEqual(64)
    expect(emoji?.char.isWellFormed()).toBe(true)
  })

  it('starts, ends or has its middle at the position', () => {
    expect(columnOf('left', 5, 4, 80)).toBe(5)
    expect(columnOf('left', 5.9, 4, 80)).toBe(5)
    expect(columnOf('right', 5, 4, 80)).toBe(2)
    expect(columnOf('center', 5, 1, 80)).toBe(5)
    expect(columnOf('center', 5, 3, 80)).toBe(4)
    expect(columnOf('center', 40, 4, 80)).toBe(38)
    // The edge of own units.
    expect(columnOf('right', 80, 4, 80)).toBe(76)
  })

  it('writes over what is there, blanks too, in the light of the phosphor and without the flash of fresh text', () => {
    const grid = createCellGrid(10, 2)
    grid.chars.fill('#')
    grid.changedAt.fill(5)
    grid.flags.fill(CellFlag.Underline | CellFlag.UnderlineColored)
    grid.underlineColor.fill(0xff0000)
    writeRun(grid, run(2, 0, 'A B', CellFlag.Inverse), EVERYWHERE)
    expect(line(grid)).toBe('##A.B#####')
    expect(grid.flags[2]).toBe(PLAIN | CellFlag.Inverse)
    expect(grid.changedAt[2]).toBe(Number.NEGATIVE_INFINITY)
    expect(grid.changedAt[1]).toBe(5)
    expect(Array.from(grid.underlineColor.slice(0, 6))).toEqual([0xff0000, 0xff0000, 0, 0, 0, 0xff0000])
  })

  it('SCENE-02 keeps to its area and to the screen', () => {
    const grid = createCellGrid(10, 2)
    writeRun(grid, run(1, 0, 'ABCDEFGH'), { left: 3, top: 0, right: 6, bottom: 1 })
    writeRun(grid, run(0, 1, 'below'), { left: 3, top: 0, right: 6, bottom: 1 })
    writeRun(grid, run(-2, 1, 'left'), EVERYWHERE)
    writeRun(grid, run(8, 1, 'right'), { ...EVERYWHERE, right: 99 })
    writeRun(grid, run(0, 7, 'nowhere'), { ...EVERYWHERE, bottom: 99 })
    expect(line(grid)).toBe('...CDE....')
    expect(line(grid, 1)).toBe('ft......ri')
  })

  it('never leaves half of a wide character', () => {
    const wide = (): CellGrid => {
      const grid = createCellGrid(10, 2)
      writeRun(grid, run(0, 0, '日日日'), EVERYWHERE)
      return grid
    }
    const over = wide()
    writeRun(over, run(1, 0, 'ab'), EVERYWHERE)
    expect(line(over)).toBe('.ab.日.....')
    expect([0, 3].map((cell) => over.flags[cell])).toEqual([PLAIN, PLAIN])
    const hidden = wide()
    blank(hidden, { left: 3, top: 0, right: 10, bottom: 1 })
    expect(line(hidden)).toBe('日.........')
    expect(hidden.flags[2]).toBe(PLAIN)
    const edge = createCellGrid(10, 2)
    writeRun(edge, run(0, 0, 'a日b'), { ...EVERYWHERE, right: 2 })
    expect(line(edge)).toBe('a.........')
    expect(edge.flags[1]).toBe(PLAIN)
  })

  it('NFR-08 knows how much light a text gives, and holds it back where it must not light up', () => {
    const lightOf = (text: string, flags = 0): readonly number[] => {
      const [cell] = glowing(run(0, 0, text, flags)).glows
      return [cell?.glow ?? -1, cell?.lit ?? -1, cell?.dimmed ?? -1]
    }
    // Plates and blocks light up all of their cells, and all of it goes where they are held. Letters stay, dimly.
    for (const [glow = 0, lit, dimmed = 1] of [lightOf(' ', CellFlag.Inverse), lightOf('█')]) {
      expect(glow).toBeGreaterThan(0.5)
      expect([lit, dimmed]).toEqual([1, 0])
    }
    const [glow = 1, lit = 1, dimmed = 1] = lightOf('w')
    expect(glow).toBeLessThan(0.25)
    expect(lit).toBeLessThan(0.3)
    expect(dimmed).toBeLessThan(0.1)
    expect(lightOf(' ')).toEqual([0, 0, 0])
    // Half a block lights up half of its cell, on a plate the other half, and a dim one is no surface that shines.
    const [whole = 1] = lightOf('█')
    for (const [half = 0, lit] of [lightOf('▄'), lightOf('▄', CellFlag.Inverse)]) expect([half / whole, lit]).toEqual([0.5, 0.5])
    expect(lightOf('█', CellFlag.Inverse)).toEqual([0, 0, 0])
    expect((lightOf('█', CellFlag.Dim)[0] ?? 0) / whole).toBeCloseTo(0.47, 1)
    expect(glowing(run(0, 0, '')).glows).toEqual([])
    const grid = createCellGrid(10, 2)
    writeRun(grid, run(0, 0, 'ab█', CellFlag.Inverse), EVERYWHERE, (cell) => cell > 0)
    expect(line(grid)).toBe('ab........')
    expect([grid.flags[0], grid.flags[1]]).toEqual([PLAIN | CellFlag.Inverse, PLAIN | CellFlag.Dim])
  })

  it('NFR-08, REMOTE-42 can make text of the terminal faint: its letters can be read, and no surface shines', () => {
    const grid = createCellGrid(8, 1)
    const set = (cell: number, char: string, flags: number): void => {
      grid.chars[cell] = char
      grid.flags[cell] = flags
      grid.fg[cell] = 0xff0000
      grid.bg[cell] = 0xffffff
      grid.changedAt[cell] = 5
    }
    set(0, 'a', CellFlag.Bold)
    set(1, 'b', CellFlag.Inverse)
    set(2, '█', PLAIN)
    set(3, '日', CellFlag.Wide | CellFlag.Selected)
    set(4, '', CellFlag.WideTail | CellFlag.Selected)
    set(5, '', CellFlag.Inverse)
    set(6, 'c', PLAIN | CellFlag.Italic | CellFlag.Underline)
    set(7, 'd', CellFlag.Bold)
    for (let cell = 0; cell < 7; cell += 1) makeFaint(grid, cell)
    expect(line(grid)).toBe('ab.日..cd')
    const own = CellFlag.DefaultBg | CellFlag.Dim
    expect([...grid.flags]).toEqual([
      own, own | CellFlag.DefaultFg, own | CellFlag.DefaultFg, own | CellFlag.DefaultFg | CellFlag.Wide, own | CellFlag.DefaultFg | CellFlag.WideTail,
      own | CellFlag.DefaultFg, own | CellFlag.DefaultFg | CellFlag.Italic, CellFlag.Bold,
    ])
    // It keeps its colour, but not that of the field behind it.
    expect([grid.fg[0], grid.bg[0], grid.fg[1], grid.changedAt[0], grid.changedAt[7]]).toEqual([0xff0000, 0, 0, Number.NEGATIVE_INFINITY, 5])
    for (let cell = 0; cell < 7; cell += 1) expect(glowOfCell(grid, cell)).toBeLessThan(0.08)
  })

  it('NFR-08 knows how bright a cell of the terminal is, whatever its colours', () => {
    const grid = createCellGrid(8, 1)
    const set = (cell: number, char: string, flags: number, fg = 0, bg = 0): void => {
      grid.chars[cell] = char
      grid.flags[cell] = flags
      grid.fg[cell] = fg
      grid.bg[cell] = bg
    }
    set(0, '', PLAIN)
    set(1, 'x', PLAIN)
    set(2, '', PLAIN | CellFlag.Inverse)
    set(3, '', PLAIN | CellFlag.Selected)
    set(4, '', CellFlag.DefaultFg, 0, 0xffffff)
    set(5, '█', CellFlag.DefaultBg, 0x808080)
    set(6, 'x', PLAIN | CellFlag.Invisible)
    set(7, '', PLAIN | CellFlag.Inverse | CellFlag.Selected)
    const lights = (phosphor: PhosphorId): number[] => Array.from({ length: 8 }, (_, cell) => Math.round(glowOfCell(grid, cell, phosphor) * 100) / 100)
    expect(lights('p7')).toEqual([0, 0.15, 0.8, 0.8, 0.8, 0.42, 0, 0])
    // The colour tube shows what was asked for: white has more light than its text, and blue hardly any.
    expect(lights('color')).toEqual([0, 0.15, 0.8, 0.8, 1.08, 0.23, 0, 0])
    set(4, '', CellFlag.DefaultFg, 0, 0x0000ff)
    expect(glowOfCell(grid, 4, 'color')).toBeLessThan(0.1)
    // The same goes for one tube after the other.
    expect(glowOfCell(grid, 5, 'p7')).toBeCloseTo(lights('p7')[5] ?? 0, 1)
  })

  it('NFR-09 works out no more than a thousand styles in a frame, and estimates the others well enough', () => {
    const [cols, rows] = [200, 60]
    const grid = createCellGrid(cols, rows)
    grid.chars.fill('▀')
    grid.flags.fill(0)
    for (let cell = 0; cell < cols * rows; cell += 1) {
      grid.fg[cell] = (cell * 7919 * 251) & 0xffffff
      grid.bg[cell] = (cell * 104_729 * 13) & 0xffffff
    }
    let calls = 0
    const light = new TerminalLight((style, phosphor) => {
      calls += 1
      return resolveCellColors(style, phosphor)
    })
    const read = (cell: number): number => {
      const seen = { ink: 0, paper: 0, cover: 0 }
      light.read(grid, cell, seen)
      return seen.cover * seen.ink + (1 - seen.cover) * seen.paper
    }
    for (const id of PHOSPHOR_IDS) {
      let furthest = 0
      let sum = 0
      for (let frame = 0; frame < 15; frame += 1) {
        light.begin(id)
        const before = calls
        for (let cell = 0; cell < cols * rows; cell += 1) {
          const level = read(cell)
          if (frame > 0 || cell % 97 !== 0) continue
          const { glyph, field } = resolveCellColors({ fg: grid.fg[cell] ?? 0, bg: grid.bg[cell] ?? 0, bold: false, dim: false, swapped: false, solid: true }, PHOSPHORS[id])
          const right = (0.4 * (luminance(glyph) + luminance(field ?? [0, 0, 0]))) / luminance(PHOSPHORS[id].text)
          furthest = Math.max(furthest, Math.abs(level - right))
          sum += level - right
        }
        expect(calls - before).toBeLessThanOrEqual(1000)
      }
      expect(furthest).toBeLessThan(0.15)
      expect(Math.abs(sum / 124)).toBeLessThan(0.03)
      // After some frames it knows them all.
      const all = calls
      light.begin(id)
      for (let cell = 0; cell < cols * rows; cell += 1) read(cell)
      expect(calls).toBe(all)
    }
  })

  it('SCENE-02 copies a grid and leaves the original alone', () => {
    const from = createCellGrid(10, 2)
    writeRun(from, run(0, 0, 'terminal'), EVERYWHERE)
    from.fg[3] = 7
    const to = createCellGrid(10, 2)
    copyGrid(from, to)
    writeRun(to, run(0, 0, 'scene'), EVERYWHERE)
    expect(line(to)).toBe('scenenal..')
    expect(to.fg[3]).toBe(0)
    expect(line(from)).toBe('terminal..')
    expect(from.fg[3]).toBe(7)
  })
})
