import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'

/** The text of docs/reference/target-look.png. */
export const REFERENCE_TEXT = [
  'Około czwartej nad ranem antena na dachu znów zaczyna',
  'buczeć. Lampa się nagrzewa, na szkle osiada kurz.',
  'Stacja nasłuchuje dalej, choć od północy milczy już każdy',
  'z kanałów.',
  '',
  'Dyżurny zapisuje ciśnienie, wiatr i godzinę. Potem',
  'gasi światło, siada przed monitorem i czeka, aż jasna',
  'kreska drgnie. Czasem trwa to całą noc, czasem tylko',
  'jeden obrót anteny.',
  '',
  'Gdy wstaje dzień, ktoś inny wyciera ekran.',
] as const

/** Box drawing, blocks, powerline, attributes: what a prompt or a TUI throws at the renderer. */
export const TUI_TEXT = [
  '┌─ retro-term ─────────┬──────────┐  ╔═══╦═══╗',
  '│ CPU ▏▎▍▌▋▊▉█████░░░░ │ 73%  ●   │  ║ A ║ B ║',
  '├──────────────────────┼──────────┤  ╠═══╬═══╣',
  '│ MEM ▁▂▃▄▅▆▇█▇▆▅▄▃▂▁  │ ▒▒▒ ▓▓▓  │  ║ ą ║ ż ║',
  '╰──────────────────────┴──────────╯  ╚═══╩═══╝',
  ' ~/projects  main \u{e0b0} \u{e0b2} λ → ✓ ✗ … "quotes" 0O1lI|',
  'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG 0123456789',
  'zażółć gęślą jaźń ZAŻÓŁĆ GĘŚLĄ JAŹŃ {}[]()<>#$%&@~^*',
] as const

export function gridFromLines(lines: readonly string[], cols: number, rows: number): CellGrid {
  const grid = createCellGrid(cols, rows)
  lines.slice(0, rows).forEach((line, row) => {
    ;[...line].slice(0, cols).forEach((char, col) => {
      grid.chars[row * cols + col] = char === ' ' ? '' : char
    })
  })
  grid.revision = 1
  return grid
}

/** Paints the 16 ANSI colours as text and as background from the given row on. */
export function paintAnsiRows(grid: CellGrid, row: number, palette: readonly number[]): void {
  palette.forEach((color, index) => {
    ;[...` ${index.toString().padStart(2)} `].forEach((char, offset) => {
      const col = (index % 8) * 5 + offset
      const line = row + Math.floor(index / 8)
      for (const [target, asBackground] of [[line, false], [line + 3, true]] as const) {
        const cell = target * grid.cols + col
        if (col >= grid.cols || cell >= grid.chars.length) continue
        grid.chars[cell] = char === ' ' ? '' : char
        if (asBackground) {
          grid.bg[cell] = color
          grid.flags[cell] = CellFlag.DefaultFg
        } else {
          grid.fg[cell] = color
          grid.flags[cell] = CellFlag.DefaultBg
        }
      }
    })
  })
  grid.revision += 1
}
