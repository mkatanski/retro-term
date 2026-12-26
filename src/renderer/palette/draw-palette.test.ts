import { COMMAND_IDS } from '@shared/commands'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { drawPalette, type PaletteScene } from './draw-palette'
import { createCatalogue, type ListedChannel, type PaletteEntry } from './entries'
import { paletteLayout } from './layout'

const CHANNELS: readonly ListedChannel[] = [
  { number: 1, title: 'zsh', shell: 'zsh', folder: '/Users/me/projects/retro-term' },
  { number: 2, title: 'vim notes.md', shell: 'zsh', folder: null },
]
const ENTRIES = createCatalogue()(DEFAULT_SETTINGS, CHANNELS)

const entry = (label: string, detail: string, id = 'channel:1'): PaletteEntry => {
  const [base] = ENTRIES
  if (base === undefined) throw new Error('There are no entries')
  return { ...base, id, label, detail }
}

const field = (text: string): PaletteScene['field'] => ({ text, from: text.length, to: text.length, composed: null })

function drawn(cols: number, rows: number, scene: Partial<PaletteScene> = {}): { readonly grid: CellGrid; readonly caret: { readonly row: number; readonly col: number } } {
  const grid = createCellGrid(cols, rows)
  grid.chars.fill('#')
  const caret = drawPalette(grid, paletteLayout(grid), { field: field(''), entries: ENTRIES, first: 0, marked: 0, isIdle: () => false, ...scene })
  return { grid, caret }
}
const lines = ({ grid }: { readonly grid: CellGrid }): string[] => Array.from({ length: grid.rows }, (_, row) =>
  grid.chars.slice(row * grid.cols, (row + 1) * grid.cols).map((char, col) => (char === '' && ((grid.flags[row * grid.cols + col] ?? 0) & CellFlag.WideTail) === 0 ? ' ' : char)).join(''))
const flagsIn = ({ grid }: { readonly grid: CellGrid }, row: number): number[] => [...grid.flags.subarray(row * grid.cols, (row + 1) * grid.cols)]

describe('PAL-01 the list on the tube', () => {
  it('stands in a frame over the terminal, with the kind, the name and the shortcut of each entry', () => {
    const picture = drawn(84, 21, { field: field('ch'), marked: 2 })
    expect(lines(picture)).toMatchInlineSnapshot(`
      [
        "####################################################################################",
        "# ┌─ LIST ───────────────────────────────────────────────────────────────────────┐ #",
        "# │ ch                                                                     3/161 │ #",
        "# ├──────────────────────────────────────────────────────────────────────────────┤ #",
        "# │ CH 1         zsh ····························· /Users/me/projects/retro-term ┃ #",
        "# │ CH 2         vim notes.md                                                    │ #",
        "# │ EDIT         COPY ···················································· CMD+C │ #",
        "# │ EDIT         PASTE ··················································· CMD+V │ #",
        "# │ EDIT         SELECT ALL ·············································· CMD+A │ #",
        "# │ EDIT         CLEAR ··················································· CMD+K │ #",
        "# │ EDIT         FIND ···················································· CMD+F │ #",
        "# │ EDIT         FIND NEXT ··············································· CMD+G │ #",
        "# │ EDIT         FIND PREVIOUS ····································· CMD+SHIFT+G │ #",
        "# │ EDIT         COPY MODE ········································· CMD+SHIFT+C │ #",
        "# │ EDIT         SELECT OUTPUT ····································· CMD+SHIFT+O │ #",
        "# │ EDIT         PREVIOUS PROMPT ········································ CMD+UP │ #",
        "# │ EDIT         NEXT PROMPT ·········································· CMD+DOWN │ #",
        "# └─ UP/DOWN CHOOSE  RETURN DO IT  ESC CLOSE ────────────────────────────────────┘ #",
        "####################################################################################",
        "####################################################################################",
        "####################################################################################",
      ]
    `)
    expect(picture.caret).toEqual({ row: 2, col: 6 })
  })

  it('NFR-07 fits into the smallest window at 200 %', () => {
    expect(lines(drawn(55, 11, { first: 2, marked: 3 }))).toMatchInlineSnapshot(`
      [
        "┌─ LIST ──────────────────────────────────────────────┐",
        "│                                               4/161 │",
        "├─────────────────────────────────────────────────────┤",
        "│ EDIT         COPY ··························· CMD+C │",
        "│ EDIT         PASTE ·························· CMD+V ┃",
        "│ EDIT         SELECT ALL ····················· CMD+A │",
        "│ EDIT         CLEAR ·························· CMD+K │",
        "│ EDIT         FIND ··························· CMD+F │",
        "│ EDIT         FIND NEXT ······················ CMD+G │",
        "│ EDIT         FIND PREVIOUS ············ CMD+SHIFT+G │",
        "└─ UP/DOWN CHOOSE  RETURN DO IT  ESC CLOSE ───────────┘",
      ]
    `)
  })

  it('cuts no command there, whatever it is called', () => {
    const { room } = paletteLayout({ cols: 55, rows: 11 })
    const commands = ENTRIES.filter(({ does }) => does.kind === 'command')
    expect(commands).toHaveLength(COMMAND_IDS.length)
    for (let first = 0; first < commands.length; first += room) {
      const text = lines(drawn(55, 11, { entries: commands, first })).join('\n')
      for (const { label, detail } of commands.slice(first, first + room)) {
        expect(text).toContain(label)
        expect(text).toContain(detail)
      }
    }
  })

  it('needs no more than a corner of the largest letters', () => {
    expect(lines(drawn(29, 6))).toMatchInlineSnapshot(`
      [
        "┌─ LIST ────────────────────┐",
        "│                     1/161 │",
        "│ CH 1 zsh  …cts/retro-term ┃",
        "│ CH 2 vim notes.md         │",
        "│ COPY ·············· CMD+C │",
        "└─ RETURN DO IT  ESC CLOSE ─┘",
      ]
    `)
    expect(lines(drawn(39, 8, { entries: [], field: field('zzz') }))).toMatchInlineSnapshot(`
      [
        "┌─ LIST ──────────────────────────────┐",
        "│ zzz                      NO MATCHES │",
        "├─────────────────────────────────────┤",
        "│                                     │",
        "│                                     │",
        "│                                     │",
        "│                                     │",
        "└─ RETURN DO IT  ESC CLOSE ───────────┘",
      ]
    `)
  })

  it('draws something in any grid', () => {
    for (let cols = 1; cols < 60; cols += 1) {
      for (let rows = 1; rows < 20; rows += 1) {
        const { grid, caret } = drawn(cols, rows, { field: field('a long text that has to be cut'), first: 3, marked: 3 })
        expect(grid.chars).toHaveLength(cols * rows)
        expect(caret.col).toBeLessThan(cols)
        expect(caret.row).toBeLessThan(rows)
      }
    }
  })
})

describe('PAL-03 what is marked, and what means nothing now', () => {
  it('the marked row is inverse from edge to edge, and no other', () => {
    const picture = drawn(80, 21, { marked: 2 })
    const { listRow, room } = paletteLayout(picture.grid)
    const isInverse = (row: number): boolean => flagsIn(picture, row).slice(1, 79).every((flags) => (flags & CellFlag.Inverse) !== 0)
    expect(Array.from({ length: room }, (_, index) => isInverse(listRow + index)).flatMap((is, index) => (is ? [index] : []))).toEqual([2])
    expect((flagsIn(picture, listRow + 2)[0] ?? 0) & CellFlag.Inverse).toBe(0)
  })

  it('what means nothing now is dim, marked or not', () => {
    const idle = new Set([ENTRIES[1]?.id, ENTRIES[2]?.id])
    const picture = drawn(80, 21, { marked: 1, isIdle: ({ id }) => idle.has(id) })
    const { listRow } = paletteLayout(picture.grid)
    const labelAt = 15
    const isDim = (index: number): boolean => ((flagsIn(picture, listRow + index)[labelAt] ?? 0) & CellFlag.Dim) !== 0
    expect([0, 1, 2, 3].map(isDim)).toEqual([false, true, true, false])
  })
})

describe('PAL-01 titles and folders of any length', () => {
  const line = (entries: readonly PaletteEntry[], cols = 55): string => lines(drawn(cols, 11, { entries }))[3] ?? ''

  it('a folder is cut at its beginning, and leaves room for the title', () => {
    expect(line([entry('a title that is longer than there is any room for', '/Users/me/projects/company/retro-term')])).toMatchInlineSnapshot(`"│ CH 1         a title that is l…  …ompany/retro-term │"`)
    expect(line([entry('zsh', '/Users/me/projects/company/product/packages/retro-term')])).toMatchInlineSnapshot(`"│ CH 1         zsh  …pany/product/packages/retro-term │"`)
  })

  it('keeps wide letters whole, and the frame where it is', () => {
    expect(line([entry('漢字'.repeat(12), '/漢字/'.repeat(9))])).toMatchInlineSnapshot(`"│ CH 1         漢字漢字漢字漢字…   …漢字//漢字//漢字/ │"`)
    const { grid } = drawn(55, 11, { entries: [entry('漢'.repeat(40), '')] })
    expect(grid.chars[3 * 55 + 54]).toBe('│')
  })

  it('leaves no half of a wide letter beside it', () => {
    const grid = createCellGrid(84, 21)
    const { cols, row, col, gutter } = paletteLayout(grid)
    const [left, right] = [col - gutter, col + cols + gutter]
    const place = (at: number): void => {
      grid.chars[at] = '漢'
      grid.flags[at] = CellFlag.Wide
      grid.flags[at + 1] = CellFlag.WideTail
    }
    place((row + 1) * 84 + left - 1)
    place((row + 1) * 84 + right - 1)
    drawPalette(grid, paletteLayout(grid), { field: field(''), entries: ENTRIES, first: 0, marked: 0, isIdle: () => false })
    expect(grid.chars[(row + 1) * 84 + left - 1]).toBe('')
    expect((grid.flags[(row + 1) * 84 + left - 1] ?? 0) & CellFlag.Wide).toBe(0)
    expect((grid.flags[(row + 1) * 84 + right] ?? 0) & CellFlag.WideTail).toBe(0)
  })
})

describe('where the list is', () => {
  const thumb = (first: number, entries = ENTRIES): number[] => {
    const picture = drawn(80, 21, { first, marked: first, entries })
    const { listRow, room } = paletteLayout(picture.grid)
    return Array.from({ length: room }, (_, index) => index).filter((index) => picture.grid.chars[(listRow + index) * 80 + 79] === '┃')
  }

  it('the frame shows it, from the first row to the last', () => {
    const { room } = paletteLayout({ cols: 80, rows: 21 })
    expect(thumb(0)[0]).toBe(0)
    expect(thumb(1)[0]).toBeGreaterThan(0)
    expect(thumb(ENTRIES.length - room).at(-1)).toBe(room - 1)
    expect(thumb(ENTRIES.length - room - 1).at(-1)).toBeLessThan(room - 1)
    expect(thumb(0, ENTRIES.slice(0, room))).toEqual([])
  })
})
