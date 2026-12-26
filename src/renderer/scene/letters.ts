import { TEXT_TONES, type TextAlign, type TextTone } from '@shared/api'
import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { LONGEST_CLUSTER } from '../terminal/cluster-limit'
import { signsOf } from '../terminal/clusters'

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

/** Share of its cell that a letter lights up, times its light, where 1 is the brightest. */
const LETTER_GLOW: Readonly<Record<TextTone, number>> = { dim: 0.07, normal: 0.15, bright: 0.2, inverse: 0.65 }
/** Blocks and shades are surfaces rather than letters. */
const BLOCK = /^[\u2580-\u259f]$/
const BLOCK_GLOW = 0.8
/** The brightest text: a letter that gives a fifth of its light takes a fifth of its cell. */
const TEXT_GLOW = 0.8
/** From this on the whole cell is lit. */
const SURFACE_GLOW = 0.5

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

/** How bright a cell is on average, 1 for the brightest, the share of it that is lit, and its light where it is held: see FlashGuard. */
export interface CellGlow {
  readonly glow: number
  readonly lit: number
  readonly dimmed: number
}
export type GlowingRun = Run & { readonly glows: readonly CellGlow[] }

export function glowing(run: Run): GlowingRun {
  const tone = TEXT_TONES.find((name) => TONE_FLAGS[name] === run.flags) ?? 'normal'
  const glows = run.cells.map(({ char }): CellGlow => {
    const isBlock = BLOCK.test(char)
    const glow = isBlock ? BLOCK_GLOW : char === '' && tone !== 'inverse' ? 0 : LETTER_GLOW[tone]
    return { glow, lit: glow > SURFACE_GLOW ? 1 : glow / TEXT_GLOW, dimmed: isBlock || char === '' ? 0 : LETTER_GLOW.dim }
  })
  return { ...run, glows }
}

/** The strongest of the three colours, 0..1. */
const strengthOf = (rgb: number): number => Math.max(rgb >> 16, (rgb >> 8) & 0xff, rgb & 0xff) / 0xff

/** How bright a cell of the terminal is on average, 1 for the brightest. */
export function glowOfCell(grid: CellGrid, cell: number): number {
  const [flags = 0, char = ''] = [grid.flags[cell], grid.chars[cell]]
  const has = (flag: number): boolean => (flags & flag) !== 0
  const ink = has(CellFlag.DefaultFg) ? 1 : strengthOf(grid.fg[cell] ?? 0)
  const paper = has(CellFlag.DefaultBg) ? 0 : strengthOf(grid.bg[cell] ?? 0)
  const tone = has(CellFlag.Dim) ? 'dim' : has(CellFlag.Bold) ? 'bright' : 'normal'
  const share = char.trim() === '' || has(CellFlag.Invisible) ? 0 : BLOCK.test(char) ? 1 : LETTER_GLOW[tone] / TEXT_GLOW
  const [front, back] = has(CellFlag.Inverse) !== has(CellFlag.Selected) ? [paper, ink] : [ink, paper]
  return TEXT_GLOW * (share * front + (1 - share) * back)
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
