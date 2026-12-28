import type { RemoteVerdict } from '@shared/api'
import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { put, write } from '../copy'

/** The keys that answer, by their number on the chassis. 2 waits for ALWAYS (R2). */
export const ANSWERS: readonly { readonly key: number; readonly verdict: RemoteVerdict; readonly legend: string }[] = [
  { key: 1, verdict: 'once', legend: 'ONCE' },
  { key: 3, verdict: 'no', legend: 'NO' },
]

export interface QuestionLine {
  readonly text: string
  /** Where the asker stands: columns `[0, to)`. */
  readonly who: number
  /** Columns `[from, to)` of each answer. */
  readonly answers: readonly { readonly verdict: RemoteVerdict; readonly from: number; readonly to: number }[]
}

const NOBODY = 'A PROGRAM IN THIS CHANNEL'
/** From the longest to the shortest: what is asked, and the room before the answers. */
const WORDS = [[' ASKS FOR THE MONITOR', 4], [' ASKS FOR THE MONITOR', 1], [' ASKS FOR MONITOR', 1], [' ASKS', 1], ['', 0]] as const
/** Less of a name says nothing. */
const LEAST_NAME = 16

/** The end of an address says whose it is, so what is too long loses its beginning. */
const shorten = (name: string, room: number): string => (name.length <= room ? name : room < 2 ? '' : `…${name.slice(1 - room)}`)

/** What the line says in so many columns (REMOTE-12): the answers always, and as much of the rest as there is room for. */
export function composeQuestion(server: string | null, cols: number): QuestionLine {
  const chips = ANSWERS.map(({ key, legend }) => ` ${key} ${legend} `)
  const answersWidth = chips.join(' ').length
  const name = server ?? NOBODY
  const roomFor = ([words, gap]: (typeof WORDS)[number]): number => cols - answersWidth - words.length - gap - 1
  const best = WORDS.find((words) => roomFor(words) >= Math.min(name.length, LEAST_NAME) && (roomFor(words) >= name.length || words[1] === 1)) ?? WORDS[WORDS.length - 1] ?? ['', 0]
  const who = ` ${shorten(name, Math.max(0, roomFor(best)))}`
  let text = `${who}${best[0]}${' '.repeat(best[1])}`.slice(0, Math.max(0, cols - answersWidth))
  const answers = chips.map((chip, index) => {
    if (index > 0) text += ' '
    const from = text.length
    text += chip
    return { verdict: ANSWERS[index]?.verdict ?? 'no', from, to: text.length }
  })
  return { text, who: who.length, answers }
}

/** Draws it over one row of the grid. */
export function drawQuestion(grid: CellGrid, row: number, { text, who, answers }: QuestionLine): void {
  const start = row * grid.cols
  for (let col = 0; col < grid.cols; col += 1) put(grid, start + col, '', 0)
  write(grid, start, text)
  write(grid, start, text.slice(0, who), CellFlag.Bold)
  for (const { from, to } of answers) write(grid, start + from, text.slice(from, to), CellFlag.Inverse)
}
