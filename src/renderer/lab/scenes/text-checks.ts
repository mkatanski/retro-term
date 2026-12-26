import { FONT_SIZES, type PhosphorId } from '@shared/settings'
import { CellFlag, createCellGrid, UNDERLINE_STYLES, underlineFlags, type CellGrid } from '../../contracts/cell-grid'
import { toOklch } from '../../gpu/text/color-space'
import { createTextLab, type Pixels, type TextLab } from '../../gpu/text/lab/show-text'
import { PHOSPHORS, srgbToLinear, type LinearRgb } from '../../gpu/phosphor'
import type { LabContext, LabScene } from '../lab-scene'

const WIDE = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Wide
const WIDE_TAIL = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.WideTail
const FIRST_KANJI = 0x4e00
const EMOJI = ['😀', '🚀', '🔥', '✅', '🍎', '🌈', '🟦', '🟩', '🟣', '🇵🇱'] as const

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Check failed: ${message}`)
}

const withOptions = (context: LabContext, options: Readonly<Record<string, string | number>>): LabContext => ({
  ...context,
  params: new URLSearchParams(Object.entries(options).map(([name, value]) => [name, String(value)])),
})

/** Fills the grid with double-width characters, `next` giving the one for each place. */
function fillWide(grid: CellGrid, next: (place: number) => string): void {
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col + 1 < grid.cols; col += 2) {
      const cell = row * grid.cols + col
      grid.chars[cell] = next((row * grid.cols + col) / 2 | 0)
      grid.flags[cell] = WIDE
      grid.flags[cell + 1] = WIDE_TAIL
    }
  }
  grid.revision += 1
}

const gridOf = ({ pass: { metrics } }: TextLab): CellGrid => createCellGrid(metrics.cols, metrics.rows)
const linearAt = ({ width, data }: Pixels, x: number, y: number): LinearRgb => {
  const channel = (offset: number): number => srgbToLinear((data[(y * width + x) * 4 + offset] ?? 0) / 255)
  return [channel(0), channel(1), channel(2)]
}

/** TEXT-06: at this size 5,000 glyphs overflow the atlas, so old ones are dropped on the way. */
async function checkAtlas(context: LabContext): Promise<void> {
  const [used, fresh] = await Promise.all([createTextLab(withOptions(context, { font: 50 })), createTextLab(withOptions(context, { font: 50 }))])
  const grid = gridOf(used)
  const perScreen = Math.floor(grid.cols / 2) * grid.rows
  for (let screen = 0; screen * perScreen < 5000; screen++) {
    fillWide(grid, (place) => String.fromCodePoint(FIRST_KANJI + screen * perScreen + place))
    used.show(grid)
  }
  fillWide(grid, (place) => EMOJI[place % 17] ?? String.fromCodePoint(FIRST_KANJI + place * 37))
  const [after, reference] = [await used.read(grid), await fresh.read(grid)]
  expect(reference.data.some((value, index) => index % 4 !== 3 && value > 0), 'the reference screen shows something')
  expect(after.data.every((value, index) => value === reference.data[index]), 'TEXT-06: a full screen is intact after 5,000 other glyphs')
}

/** COLOR-05: what is requested is what is shown. */
async function checkTruecolor(context: LabContext): Promise<void> {
  const lab = await createTextLab(withOptions(context, { phosphor: 'color' }))
  const grid = gridOf(lab)
  const colorOf = (cell: number): number => (cell * 0x05f3a7 + 0x123456) & 0xffffff
  for (let cell = 0; cell < grid.chars.length; cell++) {
    grid.bg[cell] = colorOf(cell)
    grid.flags[cell] = CellFlag.DefaultFg
  }
  const pixels = await lab.read(grid)
  const { originX, originY, cellWidth, cellHeight } = lab.pass.metrics
  for (let cell = 0; cell < grid.chars.length; cell++) {
    const x = Math.floor((originX + ((cell % grid.cols) + 0.5) * cellWidth) * context.dpr)
    const y = Math.floor((originY + (Math.floor(cell / grid.cols) + 0.5) * cellHeight) * context.dpr)
    const at = (y * pixels.width + x) * 4
    const shown = ((pixels.data[at] ?? 0) << 16) | ((pixels.data[at + 1] ?? 0) << 8) | (pixels.data[at + 2] ?? 0)
    expect(shown === colorOf(cell), `COLOR-05: ${colorOf(cell).toString(16)} is shown as ${shown.toString(16)}`)
  }
}

/** TEXT-03: whole blocks leave no dark px between them, at any size and DPR. */
async function checkSeams(context: LabContext): Promise<void> {
  for (const font of FONT_SIZES) {
    for (const dpr of [1, 2]) {
      const lab = await createTextLab(withOptions(context, { font, dpr }))
      const grid = gridOf(lab)
      grid.chars.fill('█')
      const { width, data } = await lab.read(grid)
      const { originX, originY, cellWidth, cellHeight } = lab.pass.metrics
      const [left, top] = [Math.round(originX * dpr), Math.round(originY * dpr)]
      const [right, bottom] = [left + Math.round(grid.cols * cellWidth * dpr), top + Math.round(grid.rows * cellHeight * dpr)]
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) expect((data[(y * width + x) * 4] ?? 0) > 240, `TEXT-03: gap at ${x}, ${y}, font ${font}, DPR ${dpr}`)
      }
      lab.pass.dispose()
    }
  }
}

/** TEXT-11: every line goes on from cell to cell without a seam, and no two kinds look the same. */
async function checkLines(context: LabContext): Promise<void> {
  for (const font of FONT_SIZES) {
    const lab = await createTextLab(withOptions(context, { font }))
    const grid = gridOf(lab)
    UNDERLINE_STYLES.forEach((style, row) => {
      grid.flags.fill(CellFlag.DefaultFg | CellFlag.DefaultBg | underlineFlags(style), row * grid.cols, (row + 1) * grid.cols)
    })
    const { width, data } = await lab.read(grid)
    const { originX, originY, cellWidth, cellHeight } = lab.pass.metrics
    const px = (length: number): number => Math.round(length * context.dpr)
    const [left, top, columns, height] = [px(originX), px(originY), px(cellWidth), px(cellHeight)]
    const pictures = UNDERLINE_STYLES.map((style, row) => {
      const column = (x: number): number[] => Array.from({ length: height }, (_, y) => data[((top + row * height + y) * width + left + x) * 4] ?? 0)
      const cell = Array.from({ length: columns }, (_, x) => column(x))
      const step = (x: number): number => Math.max(...column(x).map((value, y) => Math.abs(value - (column(x + 1)[y] ?? 0))))
      for (let x = columns; x < columns * 6; x++) {
        expect(column(x).every((value, y) => value === cell[x % columns]?.[y]), `TEXT-11: ${style} is not the same in every cell, font ${font}`)
      }
      if (style === 'curly') {
        const within = Math.max(...Array.from({ length: columns - 1 }, (_, x) => step(x)))
        expect(step(columns - 1) <= within, `TEXT-11: a seam in the wave, font ${font}`)
      }
      return cell.flat().join()
    })
    // At one px a dot of the font the wave is straight.
    const isCoarse = px(cellWidth) === 5
    expect(new Set(pictures).size === UNDERLINE_STYLES.length - (isCoarse ? 1 : 0), `TEXT-11: two kinds of line look the same, font ${font}`)
    lab.pass.dispose()
  }
}

/** CRT-05: 1.8 times the light at first, settled after 0.15 s, and no flash when the whole screen changes. */
async function checkFlash(context: LabContext): Promise<void> {
  const lab = await createTextLab(withOptions(context, {}))
  const grid = gridOf(lab)
  const settled = PHOSPHORS.amber.text[2]
  const { originX, originY, cellWidth, cellHeight } = lab.pass.metrics
  // Blue is the only channel of amber that stays below full scale at 1.8 times the light.
  const blueAt = async (time: number): Promise<number> => {
    const pixels = await lab.read(grid, { time })
    return linearAt(pixels, Math.floor((originX + cellWidth / 2) * context.dpr), Math.floor((originY + cellHeight / 2) * context.dpr))[2]
  }
  grid.chars[0] = '█'
  grid.changedAt[0] = 5
  grid.revision += 1
  const levels = [await blueAt(5), await blueAt(5.05), await blueAt(5.1), await blueAt(5.16)].map((level) => level / settled)
  const [first = 0, , third = 0, last = 0] = levels
  expect(Math.abs(first - 1.8) < 0.05, `CRT-05: starts at ${first.toFixed(2)} times the light`)
  expect(levels.every((level, index) => index === 0 || level < (levels[index - 1] ?? 0)), 'CRT-05: fades without steps')
  expect(third > 1.02 && Math.abs(last - 1) < 0.03, `CRT-05: ${third.toFixed(2)} after 0.1 s, ${last.toFixed(2)} after 0.16 s`)
  grid.changedAt.fill(6)
  grid.revision += 1
  expect(Math.abs((await blueAt(6)) / settled - 1) < 0.03, 'CRT-05: a full repaint does not flash')
}

/** COLOR-02: emoji give one-phosphor light, too. */
async function checkEmojiHue(context: LabContext, phosphor: PhosphorId): Promise<void> {
  const lab = await createTextLab(withOptions(context, { phosphor }))
  const grid = gridOf(lab)
  fillWide(grid, (place) => EMOJI[place % EMOJI.length] ?? '')
  const pixels = await lab.read(grid)
  const textHue = toOklch(PHOSPHORS[phosphor].text).hue
  let lit = 0
  for (let y = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++) {
      const color = linearAt(pixels, x, y)
      // Below this, rounding to 8 bits turns the hue more than the phosphor does.
      if (Math.max(...color) < 0.03) continue
      lit++
      const { chroma, hue } = toOklch(color)
      const turn = Math.abs(((hue - textHue + 540) % 360) - 180)
      expect(chroma < 0.02 || turn <= 20, `COLOR-02: an emoji turns the hue of ${phosphor} by ${turn.toFixed(1)} degrees`)
    }
  }
  expect(lit > 1000, 'emoji are drawn')
}

/** Reads pixels back and fails when a requirement is not met; shows the emoji of the last check. */
const scene: LabScene = {
  async render(context) {
    await checkAtlas(context)
    await checkTruecolor(context)
    await checkSeams(context)
    await checkLines(context)
    await checkFlash(context)
    for (const phosphor of ['amber', 'green', 'ice'] as const) await checkEmojiHue(context, phosphor)
    const lab = await createTextLab(context)
    const grid = gridOf(lab)
    fillWide(grid, (place) => EMOJI[place % 17] ?? String.fromCodePoint(FIRST_KANJI + place * 37))
    lab.show(grid)
  },
}

export default scene
