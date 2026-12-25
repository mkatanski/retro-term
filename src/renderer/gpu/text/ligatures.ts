import { CellFlag, type CellGrid } from '../../contracts/cell-grid'
import { createBitmap, downsample, fillRect, smearRight, type CoverageBitmap } from './coverage-bitmap'
import type { CellBox } from './grid-metrics'

/** VT323 has half font pixels across and whole ones down, so a cell is 10 dots wide. */
const DOTS = 10

/** What one cell of a sign shows. */
export interface LigatureTile {
  /** Unique among all tiles. */
  readonly id: string
  /** Row of font pixels, counted from the top of the cell, that the first string is. Capitals reach from 3 to 9. */
  readonly top: number
  /** DOTS characters each, # for light. */
  readonly rows: readonly string[]
}

/** One sign over all its cells, in rows of dots; `top` as in LigatureTile. */
interface Drawing {
  readonly top: number
  readonly rows: readonly string[]
}

const mirrored = ({ top, rows }: Drawing): Drawing => ({ top, rows: rows.map((dots) => [...dots].reverse().join('')) })

const AT_LEAST: Drawing = {
  top: 3,
  rows: [
    '.....###............',
    '........####........',
    '............###.....',
    '........####........',
    '.....###............',
    '....................',
    '.....##########.....',
  ],
}
const PIPE_INTO: Drawing = {
  top: 2,
  rows: [
    '....###.............',
    '....#####...........',
    '....##..###.........',
    '....##....###.......',
    '....##......###.....',
    '....##....###.......',
    '....##..###.........',
    '....#####...........',
    '....###.............',
  ],
}

const DRAWINGS: Readonly<Record<string, Drawing>> = {
  '===': {
    top: 4,
    rows: [
      '..##########################..',
      '..............................',
      '..##########################..',
      '..............................',
      '..##########################..',
    ],
  },
  '!==': {
    top: 2,
    rows: [
      '.................##...........',
      '................##............',
      '..##########################..',
      '...............##.............',
      '..##########################..',
      '..............##..............',
      '..##########################..',
      '.............##...............',
      '............##................',
    ],
  },
  '==': {
    top: 5,
    rows: [
      '..################..',
      '....................',
      '..################..',
    ],
  },
  '!=': {
    top: 3,
    rows: [
      '............##......',
      '...........##.......',
      '...##############...',
      '.........##.........',
      '...##############...',
      '.......##...........',
      '......##............',
    ],
  },
  '<=': mirrored(AT_LEAST),
  '>=': AT_LEAST,
  '|>': PIPE_INTO,
  '<|': mirrored(PIPE_INTO),
  '::': {
    top: 4,
    rows: [
      '......##....##......',
      '......##....##......',
      '....................',
      '....................',
      '......##....##......',
      '......##....##......',
    ],
  },
  '&&': {
    top: 3,
    rows: [
      '.....###.....###....',
      '....##.##...##.##...',
      '.....###.##..###.##.',
      '....##.#.##.##.#.##.',
      '...##..###.##..###..',
      '...##..#.####..#.##.',
      '....####.##.####.##.',
    ],
  },
  '||': { top: 2, rows: new Array<string>(9).fill('......##....##......') },
  '//': {
    top: 2,
    rows: [
      '.........##....##...',
      '........##....##....',
      '.......###...###....',
      '.......##....##.....',
      '......##....##......',
      '.....##....##.......',
      '....###...###.......',
      '....##....##........',
      '...##....##.........',
    ],
  },
}

/** Every sign that is joined, apart from the arrows, which may have any length. */
export const LIGATURES: readonly string[] = Object.keys(DRAWINGS)

const tilesOf = (id: string, { top, rows }: Drawing): readonly LigatureTile[] =>
  Array.from({ length: (rows[0]?.length ?? 0) / DOTS }, (_, cell) => ({
    id: `${id} ${cell}`, top, rows: rows.map((dots) => dots.slice(cell * DOTS, (cell + 1) * DOTS)),
  }))

const FIXED: ReadonlyMap<string, readonly LigatureTile[]> = new Map(LIGATURES.map((sign) => [sign, tilesOf(sign, DRAWINGS[sign] ?? { top: 0, rows: [] })]))

type ArrowPart = 'tail' | 'body' | 'head'
/** Of an arrow to the right. The head is the > of VT323 at its own place. */
const THIN: Readonly<Record<ArrowPart, Drawing>> = {
  tail: { top: 6, rows: ['..########'] },
  body: { top: 6, rows: ['##########'] },
  head: { top: 3, rows: ['..##......', '...##.....', '.....##...', '########..', '.....##...', '...##.....', '..##......'] },
}
const DOUBLE: Readonly<Record<ArrowPart, Drawing>> = {
  tail: { top: 5, rows: ['..########', '..........', '..########'] },
  body: { top: 5, rows: ['##########', '..........', '##########'] },
  head: { top: 3, rows: ['..##......', '...##.....', '#######...', '......##..', '#######...', '...##.....', '..##......'] },
}

const ARROWS = [['-', THIN], ['=', DOUBLE]] as const
/** Tile of an arrow by its line and the place in it. */
const ARROW_TILES: ReadonlyMap<string, LigatureTile> = new Map(ARROWS.flatMap(([line, parts]) =>
  (['tail', 'body', 'head'] as const).flatMap((part) => [
    [`${line} right ${part}`, parts[part]] as const,
    [`${line} left ${part}`, mirrored(parts[part])] as const,
  ])).map(([id, drawing]) => [id, { id, ...drawing }]))

function arrowTile(sign: string, cell: number): LigatureTile | undefined {
  const line = sign.includes('=') ? '=' : '-'
  if (cell === 0) return ARROW_TILES.get(sign.startsWith('<') ? `${line} left head` : `${line} right tail`)
  if (cell === sign.length - 1) return ARROW_TILES.get(sign.endsWith('>') ? `${line} right head` : `${line} left tail`)
  return ARROW_TILES.get(`${line} right body`)
}

/** Longest first. <= is a comparison, <== an arrow. */
const SIGN = /<-+>|<=+>|<-+|-+>|<={2,}|=+>|===|!==|==|!=|<=|>=|\|>|<\||::|&&|\|\||\/\//y
const PARTS = new Set('-=<>!|:&/')
/** With one of these a cell shows its own letter. A slanted sign would come apart at the borders of its cells. */
const ALONE = CellFlag.Selected | CellFlag.Invisible | CellFlag.Italic | CellFlag.Wide | CellFlag.WideTail

/**
 * Writes the tiles of all signs in a row of the grid to `tiles`, by column; the others are left alone.
 * A sign that is part of a longer run of the same character is none: a rule of ==== stays one.
 */
export function findLigatures(grid: CellGrid, row: number, cursorAt: number, tiles: (LigatureTile | undefined)[]): void {
  const { cols, chars, flags, fg, bg } = grid
  const first = row * cols
  const mayJoin = (index: number): boolean => PARTS.has(chars[index] ?? '') && ((flags[index] ?? 0) & ALONE) === 0
  const looksLike = (index: number, other: number): boolean => flags[index] === flags[other] && fg[index] === fg[other] && bg[index] === bg[other]

  let from = 0
  while (from < cols) {
    if (!mayJoin(first + from)) {
      from += 1
      continue
    }
    let to = from + 1
    while (to < cols && mayJoin(first + to) && looksLike(first + from, first + to)) to += 1
    if (to - from > 1) joinRun(chars.slice(first + from, first + to).join(''), from, cursorAt - first, tiles)
    from = to
  }
}

function joinRun(run: string, column: number, cursor: number, tiles: (LigatureTile | undefined)[]): void {
  let at = 0
  while (at < run.length) {
    SIGN.lastIndex = at
    const sign = SIGN.exec(run)?.[0]
    if (sign === undefined || run[at - 1] === sign[0] || run[at + sign.length] === sign.at(-1)) {
      at += 1
      continue
    }
    const start = column + at
    at += sign.length
    if (cursor >= start && cursor < column + at) continue
    const fixed = FIXED.get(sign)
    for (let cell = 0; cell < sign.length; cell += 1) tiles[start + cell] = fixed === undefined ? arrowTile(sign, cell) : fixed[cell]
  }
}

/** The tile at exactly the size of the cell, with the soft edges that VT323 has where half a font pixel is no whole px. */
export function drawLigatureTile({ top, rows }: LigatureTile, { pixel, width, height }: CellBox, bold: boolean): CoverageBitmap {
  const doubled = createBitmap(2 * width, 2 * height)
  rows.forEach((dots, row) => {
    const y = 2 * (top + row) * pixel
    for (let dot = 0; dot < DOTS; dot += 1) if (dots[dot] === '#') fillRect(doubled, dot * pixel, y, (dot + 1) * pixel, y + 2 * pixel)
  })
  const coverage = downsample(doubled, 2)
  return bold ? smearRight(coverage, Math.ceil(pixel / 2), Math.ceil(pixel / 2)) : coverage
}
