import { TEXT_TONES, type TextAlign, type TextTone } from '@shared/api'
import type { PhosphorId } from '@shared/settings'
import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { LONGEST_CLUSTER } from '../terminal/cluster-limit'
import { signsOf } from '../terminal/clusters'
import { PHOSPHORS, srgbToLinear, type Phosphor } from '../gpu/phosphor'
import { resolveCellColors } from '../gpu/text/cell-colors'
import { cellStyle } from '../gpu/text/cell-style'
import { luminance } from '../gpu/text/color-space'
import { TEXT_GLOW } from './glow'

/** One cell of a text; '' is blank. */
interface Letter {
  readonly char: string
  /** Wide, WideTail or nothing. */
  readonly flags: number
}

/** A piece of text on its way to the grid. */
export interface Run {
  readonly col: number
  readonly row: number
  readonly cells: readonly Letter[]
  /** CellFlag of its tone. */
  readonly flags: number
}

/** Cells; right and bottom are the first ones outside. */
export interface CellArea {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export const TONE_FLAGS: Readonly<Record<TextTone, number>> = { dim: CellFlag.Dim, normal: 0, bright: CellFlag.Bold, inverse: CellFlag.Inverse }

/** Share of its cell that a letter lights up, or leaves on a plate, times its light. */
const LETTER_GLOW: Readonly<Record<TextTone, number>> = { dim: 0.07, normal: 0.15, bright: 0.2, inverse: 0.65 }
/** Blocks and shades are surfaces rather than letters. */
const BLOCK = /^[\u2580-\u259f]$/
/** Eighths of their cells that they cover, from U+2580 on. */
const BLOCK_EIGHTHS = [4, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1, 4, 2, 4, 6, 1, 1, 2, 2, 2, 6, 4, 6, 6, 2, 4, 6] as const
/** What is dim has so much of its light left. */
const DIM_GAIN = LETTER_GLOW.dim / LETTER_GLOW.normal
const coverOf = (block: string): number => (BLOCK_EIGHTHS[block.charCodeAt(0) - 0x2580] ?? 8) / 8

const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg
const ASCII = /^[ -~]*$/
const MARK = /^\p{M}/u
/**
 * Joiners, marks of direction and the like: nothing to see, and they would change what stands around them. In an emoji
 * they say what it is: joiners before the next one, and the tags that make a flag of a black one.
 */
const UNSEEN = /\p{Cf}/gu
const UNSEEN_IN_EMOJI = /(?!\u200d\p{Extended_Pictographic}|[\u{e0020}-\u{e007f}])\p{Cf}/gu
const EMOJI = /^\p{Extended_Pictographic}/u
const ROUNDING = 1e-6

/** Widths are those of the terminal, so that a program can count on them. */
export function splitText(text: string): readonly Letter[] {
  if (ASCII.test(text)) return Array.from(text, (char) => ({ char: char === ' ' ? '' : char, flags: 0 }))
  return signsOf(text).flatMap(({ text: sign, width }): Letter[] => {
    const char = shorten(sign.replaceAll(EMOJI.test(sign) ? UNSEEN_IN_EMOJI : UNSEEN, ''))
    if (char === '' || MARK.test(char)) return []
    if (width === 2) return [{ char, flags: CellFlag.Wide }, { char: '', flags: CellFlag.WideTail }]
    return [{ char: char === ' ' ? '' : char, flags: 0 }]
  })
}

/** As for the terminal's own cells, and never half of a character. */
function shorten(sign: string): string {
  if (sign.length <= LONGEST_CLUSTER) return sign
  const start = sign.slice(0, LONGEST_CLUSTER)
  return start.isWellFormed() ? start : start.slice(0, -1)
}

/** Cells that a text takes. */
export const textCells = (text: string): number => (ASCII.test(text) ? text.length : splitText(text).length)

/**
 * How bright a cell is on average, 1 for the brightest, and how bright that of it is that shines, the share of it that is
 * lit, and its light where it is held: see FlashGuard. A plate is lit as a whole, though its letters are holes in it.
 */
export interface CellGlow {
  readonly glow: number
  readonly level: number
  readonly lit: number
  readonly dimmed: number
}
export type GlowingRun = Run & { readonly glows: readonly CellGlow[] }

export function glowing(run: Run): GlowingRun {
  const tone = TEXT_TONES.find((name) => TONE_FLAGS[name] === run.flags) ?? 'normal'
  const glows = run.cells.map(({ char }): CellGlow => {
    const isBlock = BLOCK.test(char)
    const isPlate = tone === 'inverse'
    if (isBlock || char === '') {
      const cover = isBlock ? coverOf(char) : 0
      const lit = isPlate ? 1 - cover : cover
      const level = TEXT_GLOW * (tone === 'dim' ? DIM_GAIN : 1)
      return { glow: level * lit, level, lit, dimmed: 0 }
    }
    return { glow: LETTER_GLOW[tone], level: TEXT_GLOW * (tone === 'dim' ? DIM_GAIN : 1), lit: isPlate ? 1 : LETTER_GLOW[tone] / TEXT_GLOW, dimmed: LETTER_GLOW.dim }
  })
  return { ...run, glows }
}

/** Share of its cell that a letter covers. */
const LETTER_COVER = LETTER_GLOW.normal / TEXT_GLOW
/** Whatever changes the light of a cell besides its colours. */
const STYLES = [CellFlag.Bold, CellFlag.Dim, CellFlag.Inverse, CellFlag.Selected, CellFlag.OwnAnsiFg, CellFlag.OwnDarkFg] as const
const NO_FIELD = CellFlag.DefaultBg | CellFlag.Inverse | CellFlag.Selected

/** The light of a cell of the terminal: how bright its character and its field are, and the share of it that the character covers. */
export interface CellLight {
  ink: number
  paper: number
  cover: number
}

/** So many styles are worked out in one frame, the others are estimated until there is time for them (NFR-09). */
const MOST_NEW = 1000
const MOST_KNOWN = 1 << 15
const NO_COLOR = 1 << 15
/** Linear light for the numbers in a colour. */
const LINEAR = Float32Array.from({ length: 256 }, (_, value) => srgbToLinear(value / 255))

/** Colours that hardly differ are the same here: five bits of each channel. */
const roughly = (rgb: number): number => ((rgb >> 9) & 0x7c00) | ((rgb >> 6) & 0x3e0) | ((rgb >> 3) & 0x1f)

type Levels = readonly [ink: number, paper: number]

/** Knows how bright the cells of a terminal are on a tube, whatever their colours. */
export class TerminalLight {
  readonly #resolve: typeof resolveCellColors
  readonly #known = new Map<number, Levels>()
  #phosphor: Phosphor = PHOSPHORS.amber
  #left = MOST_NEW

  constructor(resolve = resolveCellColors) {
    this.#resolve = resolve
  }

  /** A new frame, on this tube. */
  begin(id: PhosphorId): void {
    if (PHOSPHORS[id] !== this.#phosphor || this.#known.size > MOST_KNOWN) this.#known.clear()
    this.#phosphor = PHOSPHORS[id]
    this.#left = MOST_NEW
  }

  /** Writes it to `light`, so that a screen full of cells leaves nothing behind. */
  read(grid: CellGrid, cell: number, light: CellLight): void {
    const flags = grid.flags[cell] ?? 0
    const char = grid.chars[cell] ?? ''
    const isBlank = char === '' || char === ' ' || (flags & CellFlag.Invisible) !== 0
    const isBlock = !isBlank && BLOCK.test(char)
    light.cover = isBlank ? 0 : isBlock ? coverOf(char) : LETTER_COVER
    light.ink = 0
    light.paper = 0
    if (cell < 0 || (isBlank && (flags & NO_FIELD) === CellFlag.DefaultBg)) return
    const [ink, paper] = this.#levelsOf(grid, cell, flags, isBlock)
    light.ink = ink
    light.paper = paper
  }

  #levelsOf(grid: CellGrid, cell: number, flags: number, isBlock: boolean): Levels {
    const fg = (flags & CellFlag.DefaultFg) !== 0 ? NO_COLOR : roughly(grid.fg[cell] ?? 0)
    const bg = (flags & CellFlag.DefaultBg) !== 0 ? NO_COLOR : roughly(grid.bg[cell] ?? 0)
    let style = isBlock ? 1 : 0
    for (const flag of STYLES) style = style * 2 + ((flags & flag) !== 0 ? 1 : 0)
    const key = (fg * 2 * NO_COLOR + bg) * 2 ** (STYLES.length + 1) + style
    const known = this.#known.get(key)
    if (known !== undefined) return known
    if (this.#left === 0) return this.#estimate(grid, cell, flags)
    this.#left -= 1
    const { glyph, field } = this.#resolve(cellStyle(grid, cell, isBlock), this.#phosphor)
    const whole = luminance(this.#phosphor.text)
    const levels = [(TEXT_GLOW * luminance(glyph)) / whole, field === null ? 0 : (TEXT_GLOW * luminance(field)) / whole] as const
    this.#known.set(key, levels)
    return levels
  }

  #estimate(grid: CellGrid, cell: number, flags: number): Levels {
    const ink = ((flags & CellFlag.DefaultFg) !== 0 ? TEXT_GLOW : this.#glowOf(grid.fg[cell] ?? 0)) * ((flags & CellFlag.Dim) !== 0 ? DIM_GAIN : 1)
    const paper = (flags & CellFlag.DefaultBg) !== 0 ? 0 : this.#glowOf(grid.bg[cell] ?? 0)
    return ((flags & CellFlag.Inverse) !== 0) !== ((flags & CellFlag.Selected) !== 0) ? [paper, ink] : [ink, paper]
  }

  /** About what cell-colors.ts makes of a surface of this colour. */
  #glowOf(rgb: number): number {
    const light = 0.2126 * (LINEAR[rgb >> 16] ?? 0) + 0.7152 * (LINEAR[(rgb >> 8) & 0xff] ?? 0) + 0.0722 * (LINEAR[rgb & 0xff] ?? 0)
    if (!this.#phosphor.monochrome) return (TEXT_GLOW * light) / luminance(this.#phosphor.text)
    const drive = Math.max(0, (Math.cbrt(light) - 0.1) / 0.9)
    return TEXT_GLOW * (drive * drive * (3 - 2 * drive)) ** 1.2
  }
}

/** The first column of a text of `length` cells at `x`; `right` is the first column outside. */
export function columnOf(align: TextAlign, x: number, length: number, right: number): number {
  if (align === 'left') return Math.floor(x + ROUNDING)
  if (align === 'right') return Math.min(Math.floor(x + ROUNDING), Math.abs(x - right) < ROUNDING ? right - 1 : Number.POSITIVE_INFINITY) - length + 1
  return Math.round(x - length / 2)
}

function clear(grid: CellGrid, cell: number): void {
  grid.chars[cell] = ''
  grid.fg[cell] = 0
  grid.bg[cell] = 0
  grid.underlineColor[cell] = 0
  grid.flags[cell] = PLAIN
  grid.changedAt[cell] = Number.NEGATIVE_INFINITY
}

/** Where a stretch of cells ends within a wide character, its other half outside goes, too. */
function cutLoose(grid: CellGrid, first: number, last: number): void {
  if (((grid.flags[first] ?? 0) & CellFlag.WideTail) !== 0) clear(grid, first - 1)
  if (((grid.flags[last] ?? 0) & CellFlag.Wide) !== 0) clear(grid, last + 1)
}

/** Takes away the text in these cells. */
export function blank(grid: CellGrid, bounds: CellArea): void {
  const right = Math.min(bounds.right, grid.cols)
  if (right <= bounds.left) return
  for (let row = bounds.top; row < Math.min(bounds.bottom, grid.rows); row += 1) {
    const [first, end] = [row * grid.cols + bounds.left, row * grid.cols + right]
    cutLoose(grid, first, end - 1)
    for (let cell = first; cell < end; cell += 1) clear(grid, cell)
  }
}

/** How bright a cell of the terminal is on average when it is faint, see makeFaint(). */
export function faintGlowOf({ chars }: CellGrid, cell: number): number {
  const char = chars[cell] ?? ''
  return char.trim() === '' || BLOCK.test(char) ? 0 : LETTER_GLOW.dim
}

/** What stays of a faint cell besides its letter: its width, its slant, and that nobody is meant to see it. */
const FAINT_KEEPS = CellFlag.Wide | CellFlag.WideTail | CellFlag.Italic | CellFlag.Invisible

/**
 * Leaves of a cell of the terminal a letter that can just be read, without its field: too little light for a flash (NFR-08).
 * Text in the colour of its field stays hidden.
 */
export function makeFaint(grid: CellGrid, cell: number): void {
  const [flags = 0, char = '', fg = 0, bg = 0] = [grid.flags[cell], grid.chars[cell], grid.fg[cell], grid.bg[cell]]
  const isSwapped = ((flags & CellFlag.Inverse) !== 0) !== ((flags & CellFlag.Selected) !== 0)
  const isHidden = (flags & PLAIN) === 0 && fg === bg
  clear(grid, cell)
  if (!isHidden && !BLOCK.test(char)) grid.chars[cell] = char
  if (!isSwapped) grid.fg[cell] = fg
  grid.flags[cell] = CellFlag.Dim | CellFlag.DefaultBg | (flags & FAINT_KEEPS) | (isSwapped ? CellFlag.DefaultFg : flags & CellFlag.DefaultFg)
}

/** Writes over what is there. `isHeld` names cells that must not light up now (NFR-08): letters are dim there, blocks dark. */
export function writeRun(grid: CellGrid, { col, row, cells, flags }: Run, bounds: CellArea, isHeld?: (cell: number) => boolean): void {
  if (row < Math.max(0, bounds.top) || row >= Math.min(bounds.bottom, grid.rows)) return
  const from = Math.max(col, bounds.left, 0)
  const to = Math.min(col + cells.length, bounds.right, grid.cols)
  if (to <= from) return
  const start = row * grid.cols
  cutLoose(grid, start + from, start + to - 1)
  for (let at = from; at < to; at += 1) {
    const cell = start + at
    const letter = cells[at - col]
    clear(grid, cell)
    const isHalf = letter === undefined || (at === from && (letter.flags & CellFlag.WideTail) !== 0) || (at === to - 1 && (letter.flags & CellFlag.Wide) !== 0)
    if (isHalf) continue
    const held = isHeld?.(cell) === true
    if (held && BLOCK.test(letter.char)) continue
    grid.chars[cell] = letter.char
    grid.flags[cell] = PLAIN | letter.flags | (held ? CellFlag.Dim : flags)
  }
}

/** Both have the same size. */
export function copyGrid(from: CellGrid, to: CellGrid): void {
  for (let cell = 0; cell < from.chars.length; cell += 1) to.chars[cell] = from.chars[cell] ?? ''
  to.fg.set(from.fg)
  to.bg.set(from.bg)
  to.underlineColor.set(from.underlineColor)
  to.flags.set(from.flags)
  to.changedAt.set(from.changedAt)
}
