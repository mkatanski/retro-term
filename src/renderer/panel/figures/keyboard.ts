import { acceleratorProblem } from '@shared/accelerator'
import { commandInfo } from '@shared/commands'
import { accelerator, capName, capsText, isModifier } from '../catalog/caps'
import type { Arrow, Direction, Surface } from '../draw/surface'
import { belongsToShell, BOARD, BOARD_COLS, boardState, HIGH_KEYS, ownerOf, standingOf, type BoardKey, type BoardState, type KeyStanding } from './keyboard-keys'
import type { PanelState } from '../model/state'
import type { Figure, FigureInput, Plot } from './plot'

const ARROWS: Readonly<Record<string, Direction>> = { Left: 'left', Right: 'right', Up: 'up', Down: 'down' }
const LEGEND: readonly (readonly [KeyStanding, string])[] = [['free', 'FREE'], ['taken', 'TAKEN'], ['refused', 'NOT YOURS'], ['held', 'HELD']]
/** Px between a key's frame and its cells. */
const INSET = 2
/** Columns of F13 to F20 beside the keyboard, and the blanks before them. */
const [SIDE_COLS, SIDE_GAP] = [16, 3]

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

function hatch(s: Surface, { x, y, width, height }: Box): void {
  for (let offset = -height + 5; offset < width; offset += 6) {
    const [from, to] = [Math.max(offset, 0), Math.min(offset + height, width)]
    s.strokes.line(x + from, y + height - (from - offset), x + to, y + height - (to - offset), { width: 1, light: 0.5 })
  }
}

/** One key in the form of its standing: thin frame, hatched, crossed out or filled. */
function drawKey(s: Surface, box: Box, standing: KeyStanding, arrow?: Arrow): void {
  const { x, y, width, height } = box
  if (standing === 'held' && s.hasPlates) {
    s.fill(x, y, width, height, arrow)
    return
  }
  if (arrow !== undefined) s.drawArrow(arrow, standing === 'held' ? 2 : standing === 'free' || standing === 'taken' ? 1 : 0.45)
  const light = { plain: 0.4, dead: 0.25, free: 0.95, taken: 0.95, refused: 0.4, held: 2 }[standing]
  s.strokes.rect(x, y, width, height, { width: standing === 'held' ? 2.5 : 1.25, light })
  if (standing === 'taken') hatch(s, box)
  if (standing === 'refused') s.strokes.line(x, y + height, x + width, y, { width: 1.25, light: 0.55 })
}

const lookOf = (standing: KeyStanding): { readonly dim?: boolean; readonly hot?: boolean } =>
  (standing === 'held' ? { hot: true } : { dim: standing === 'plain' || standing === 'dead' || standing === 'refused' })

const nameOf = (key: string): string => (key === 'Space' || ARROWS[key] !== undefined ? '' : capName(key).toUpperCase())

/** Where a key stands in its row, in columns: its frame, and the first letter of its name. */
interface Place { readonly key: string; readonly from: number; readonly to: number; readonly text: number }

/**
 * Letters stand in whole cells, so some names cannot stand in the middle of their key. Its frame begins half a column
 * earlier then, and no letter touches it.
 */
function placeKeys(keys: readonly BoardKey[], col: number, end: number): Place[] {
  let at = col
  const starts = keys.map(([key, cols]) => {
    const [start, spare] = [at, cols - nameOf(key).length]
    at += cols
    return { key, from: nameOf(key) !== '' && spare % 2 === 1 ? start - 0.5 : start, text: start + Math.floor(spare / 2) }
  })
  return starts.map((start, index) => ({ ...start, to: starts[index + 1]?.from ?? end }))
}

function drawNamedKey(s: Surface, row: number, { key, from, to, text }: Place, board: BoardState): void {
  const standing = standingOf(key, board)
  const box = { x: s.x(from) + INSET, y: s.y(row) + INSET, width: (to - from) * s.cw - 2 * INSET, height: s.ch - 2 * INSET }
  if (standing !== 'dead') s.area(from, row, to - from, 1, { kind: 'cap', key })
  if (key === 'Up') {
    // Up and Down share one place, one above the other.
    const half = box.height / 2
    const small = (y: number, direction: Direction): Arrow => ({ x: box.x + box.width / 2, y: y + half / 2, size: half * 0.24, direction })
    drawKey(s, { ...box, height: half }, standing, small(box.y, 'up'))
    drawKey(s, { ...box, y: box.y + half, height: half }, standingOf('Down', board), small(box.y + half, 'down'))
    s.areas.push({ x: s.x(from), y: s.y(row + 0.5), width: (to - from) * s.cw, height: s.ch / 2, target: { kind: 'cap', key: 'Down' } })
    return
  }
  const arrow = ARROWS[key]
  if (arrow !== undefined) drawKey(s, box, standing, s.arrowIn(from + 1, row, arrow))
  else if (standing === 'held' && s.hasPlates) s.plate(text, row, nameOf(key), from, to)
  else {
    drawKey(s, box, standing)
    s.text(text, row, nameOf(key), lookOf(standing))
  }
}

function drawSample(s: Surface, col: number, row: number, standing: KeyStanding, word: string): void {
  drawKey(s, { x: s.x(col) + INSET, y: s.y(row) + INSET + 2, width: 2 * s.cw - 2 * INSET, height: s.ch - 2 * INSET - 4 }, standing)
  s.text(col + 3, row, word, { dim: true })
}

function drawLegend(s: Surface, col: number, row: number): void {
  let at = col
  for (const [standing, word] of LEGEND) {
    drawSample(s, at, row, standing, word)
    at += 3 + word.length + 2
  }
}

/** What stands right of a keyboard that has no lines to spare: F13 to F20 in two rows, and the legend. */
function drawSide(s: Surface, col: number, row: number, board: BoardState): void {
  const half = HIGH_KEYS.length / 2
  for (const [line, keys] of [HIGH_KEYS.slice(0, half), HIGH_KEYS.slice(half)].entries()) {
    for (const place of placeKeys(keys, col, col + SIDE_COLS - 0.5)) drawNamedKey(s, row + line, place, board)
  }
  for (const [line, [standing, word]] of LEGEND.entries()) drawSample(s, col, row + 2 + line, standing, word)
}

/** What the pointer is on: the shortcut it would make and whose it is. */
function hoverLine(key: string | null, board: BoardState): string {
  if (key === null || isModifier(key)) return ''
  const standing = standingOf(key, board)
  const shortcut = capsText(accelerator(board.held, key))
  const owner = ownerOf(key, board)
  if (owner !== null) return `${shortcut}  ${commandInfo(owner).label.toUpperCase()}`
  return standing === 'free' ? `${shortcut}  FREE` : standing === 'refused' ? `${shortcut}  NOT YOURS TO TAKE` : ''
}

function draw(plot: Plot, board: BoardState, hover: string | null): void {
  const { s, cells } = plot
  // The line of a frame runs through the first row. Without one the keyboard belongs to the drawer above it.
  const margin = plot.compact ? 0 : 1
  const rows = cells.rows - margin
  const [legend, hovering] = [rows >= BOARD.length + 4, rows >= BOARD.length + 5]
  const beside = plot.compact && !legend && cells.cols >= 2 + BOARD_COLS + SIDE_GAP + SIDE_COLS
  const high = rows <= BOARD.length || beside ? 0 : rows === BOARD.length + 1 ? 1 : 2
  const used = BOARD.length + high + (legend ? 2 : 0) + (hovering ? 1 : 0)
  // Below a drawer it begins where the words of the drawer do.
  const col = plot.compact ? cells.col + 2 : plot.centred(BOARD_COLS)
  const top = cells.row + margin + (plot.compact ? 0 : Math.max(0, Math.floor((rows - used) / 2)))
  let row = top
  plot.hole(col, top, BOARD_COLS, used)
  if (high > 0) {
    const cols = HIGH_KEYS.reduce((sum, [, width]) => sum + width, 0)
    const from = col + Math.floor((BOARD_COLS - cols) / 2)
    for (const place of placeKeys(HIGH_KEYS, from, from + cols - 0.5)) drawNamedKey(s, row, place, board)
    row += high
  }
  for (const keys of BOARD) {
    for (const place of placeKeys(keys, col, col + BOARD_COLS)) drawNamedKey(s, row, place, board)
    row += 1
  }
  if (beside) drawSide(s, col + BOARD_COLS + SIDE_GAP, top, board)
  if (legend) drawLegend(s, col + 2, row + 1)
  if (hovering) s.text(col + 2, row + 2, hoverLine(hover, board), { hot: true })
}

/** Whose a shortcut is that was looked up. */
function lookedReading(board: BoardState): string {
  if (board.pressed === null) return ''
  const owner = ownerOf(board.pressed, board)
  if (owner !== null) return commandInfo(owner).label.toUpperCase()
  return acceleratorProblem(accelerator(board.held, board.pressed)) === null ? 'FREE' : 'NOT YOURS TO TAKE'
}

function titles(board: BoardState, { recorder, find }: PanelState): { readonly title: string; readonly reading: string } {
  if (belongsToShell(board)) {
    const names = capsText(accelerator(board.held, '').replace(/\+$/, ''))
    return { title: `${names}${board.held.length === 1 ? ' ALONE' : ''} BELONGS TO THE SHELL`, reading: '' }
  }
  if (recorder === null && find?.looked != null) return { title: 'KEYBOARD', reading: lookedReading(board) }
  if (board.held.length > 0) return { title: 'KEYBOARD', reading: `WITH ${capsText(accelerator(board.held, '').replace(/\+$/, ''))}` }
  if (recorder !== null) return { title: 'KEYBOARD', reading: 'HOLD CMD, OR CTRL AND OPT' }
  return { title: 'KEYBOARD', reading: board.pressed === null ? 'NO SHORTCUT' : '' }
}

/** The keyboard: which keys are free, taken, not to be had, or held, with the modifiers that count now. */
export function keyboard({ state, row }: FigureInput): Figure {
  const board = boardState(state, row)
  return { ...titles(board, state), draw: (plot) => { draw(plot, board, state.hoverKey) } }
}
