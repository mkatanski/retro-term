import { CellFlag } from '../../contracts/cell-grid'
import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'

const range = (first: number, count: number): string => Array.from({ length: count }, (_, index) => String.fromCodePoint(first + index)).join('')
/** Box characters with a gap between them, so that each can be told apart. */
const spaced = (text: string): string => [...text].join(' ')

const LINES = [
  ...[0, 1, 2, 3].map((part) => spaced(range(0x2500 + part * 32, 32))),
  spaced(range(0x2580, 32)),
  '⠁⠂⠄⡀⠈⠐⠠⢀ ⣿⣿⣿⣷⣶⣦⣤⣄⣀⡀ ⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏ \u{e0b0}\u{e0b1}\u{e0b2}\u{e0b3}',
  '╭──────╮ ╔═╦══╗ ┏━┳━━┓ ┌┄┄┐ ╓─╥──╖ ╒═╤══╕ ╱╲ ╳╳',
  '│ over │ ╠═╬══╣ ┣━╋━━┫ ┆  ┆ ╟─╫──╢ ╞═╪══╡ ╲╱ ╳╳',
  '╰──────╯ ╚═╩══╝ ┗━┻━━┛ └┄┄┘ ╙─╨──╜ ╘═╧══╛',
] as const
const SYMBOLS = 'λ Ж π Ω ∞ ≠ ≤ ± ← ↑ → ↓ ⇒ ● ○ ■ □ ▲ ▼ ◆ ✓ ✗ ✻ ✶ ⏺ ⎿ ⌘ ⏎ ☺ ❤ ⚠ ★ x̌ ﬁ ⓘ'
/** Double-width: each takes two cells. */
const WIDE = ['漢', '字', 'か', '한', '😀', '🚀', '🔥', '✅', '👩‍💻', '🇵🇱', '❤️', '🍎', '🌈', '⬛', '⬜'] as const
/** TEXT-08: signs of several characters, one picture each. */
const CLUSTERS = [
  '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', '\u{1f1f5}\u{1f1f1}', '\u{1f1e9}\u{1f1ea}', '\u{1f44d}\u{1f3fd}', '\u2764\ufe0f', '1\ufe0f\u20e3', '\u{1fae0}',
  '\u{1f469}\u{1f3fb}\u200d\u2764\ufe0f\u200d\u{1f48b}\u200d\u{1f468}\u{1f3fb}', '\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}',
  '\u0e01\u0e33', '\u0915\u094d\u0937\u093f', '\u1112\u1161\u11ab',
] as const
const DECOMPOSED = 'zażółć gęślą jaźń ZAŻÓŁĆ GĘŚLĄ JAŹŃ'.normalize('NFD')

/** TEXT-02 to TEXT-04: procedural glyphs, fallback fonts, emoji and decomposed Polish. Options: phosphor, font, raster=1. */
const scene: LabScene = {
  async render(context) {
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    const grid = gridFromLines(LINES, cols, rows)
    // The fixture splits by code point; clusters have to share a cell.
    const segmenter = new Intl.Segmenter()
    const put = (row: number, texts: readonly string[], step: number): void => {
      texts.forEach((text, index) => {
        const cell = row * cols + index * step
        if (index * step + step > cols || cell >= grid.chars.length) return
        grid.chars[cell] = text === ' ' ? '' : text
        if (step === 1) return
        grid.flags[cell] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Wide
        grid.flags[cell + 1] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.WideTail
      })
    }
    const graphemes = (text: string): string[] => [...segmenter.segment(text)].map(({ segment }) => segment)
    put(9, graphemes(SYMBOLS), 1)
    put(10, WIDE, 2)
    put(11, graphemes(DECOMPOSED), 1)
    put(12, CLUSTERS, 2)
    grid.revision += 1
    lab.show(grid)
  },
}

export default scene
