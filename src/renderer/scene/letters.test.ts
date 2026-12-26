import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { blank, columnOf, copyGrid, glowOfCell, glowing, splitText, textCells, writeRun, type Run } from './letters'

const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg
const EVERYWHERE = { left: 0, top: 0, right: 10, bottom: 2 }
const run = (col: number, row: number, text: string, flags = 0): Run => ({ col, row, cells: splitText(text), flags })
const line = ({ chars, cols }: CellGrid, row = 0): string => chars.slice(row * cols, (row + 1) * cols).map((char) => char || '.').join('')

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
    expect(glowing(run(0, 0, '')).glows).toEqual([])
    const grid = createCellGrid(10, 2)
    writeRun(grid, run(0, 0, 'ab█', CellFlag.Inverse), EVERYWHERE, (cell) => cell > 0)
    expect(line(grid)).toBe('ab........')
    expect([grid.flags[0], grid.flags[1]]).toEqual([PLAIN | CellFlag.Inverse, PLAIN | CellFlag.Dim])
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
    const lights = Array.from({ length: 8 }, (_, cell) => Math.round(glowOfCell(grid, cell) * 100) / 100)
    expect(lights).toEqual([0, 0.15, 0.8, 0.8, 0.8, 0.4, 0, 0])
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
