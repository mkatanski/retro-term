import type { RemoteVerdict } from '@shared/api'
import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { put, write } from '../copy'

interface Answer {
  /** Its number on the chassis. */
  readonly key: number
  readonly verdict: RemoteVerdict
  readonly legend: string
}

const ANSWERS: readonly Answer[] = [
  { key: 1, verdict: 'once', legend: 'ONCE' },
  { key: 2, verdict: 'always', legend: 'ALWAYS' },
  { key: 3, verdict: 'no', legend: 'NO' },
]

/** What the user may answer: ALWAYS only where main has said so (REMOTE-21). */
export const answersTo = (mayTrust: boolean): readonly Answer[] => ANSWERS.filter(({ verdict }) => mayTrust || verdict !== 'always')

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

/** The answers, from the widest to the narrowest. */
const CHIPS: readonly ((answer: Answer) => string)[] = [({ key, legend }) => ` ${key} ${legend} `, ({ key, legend }) => `${key} ${legend}`, ({ legend }) => legend]

/** The first way to write the answers that leaves room for a name; whoever says ALWAYS has to see to whom. */
function chipsFor(mayTrust: boolean, name: string, cols: number): readonly string[] {
  const ways = CHIPS.map((write) => answersTo(mayTrust).map(write))
  const [widest = []] = ways
  if (!mayTrust) return widest
  return ways.find((chips) => cols - chips.join(' ').length - 2 >= Math.min(name.length, LEAST_NAME)) ?? ways.at(-1) ?? widest
}

/** What the line says in so many columns (REMOTE-12): the answers always, and as much of the rest as there is room for. */
export function composeQuestion(server: string | null, cols: number, mayTrust = false): QuestionLine {
  const name = server ?? NOBODY
  const chips = chipsFor(mayTrust, name, cols)
  const answersWidth = chips.join(' ').length
  const roomFor = ([words, gap]: (typeof WORDS)[number]): number => cols - answersWidth - words.length - gap - 1
  const best = WORDS.find((words) => roomFor(words) >= Math.min(name.length, LEAST_NAME) && (roomFor(words) >= name.length || words[1] === 1)) ?? WORDS[WORDS.length - 1] ?? ['', 0]
  // Answers without blanks of their own need one before them.
  const isTight = chips[0]?.startsWith(' ') === false && best[1] === 0
  const who = ` ${shorten(name, Math.max(0, roomFor(best) - (isTight ? 1 : 0)))}`
  let text = `${who}${best[0]}${' '.repeat(isTight ? 1 : best[1])}`.slice(0, Math.max(0, cols - answersWidth))
  const answers = chips.map((chip, index) => {
    if (index > 0) text += ' '
    const from = text.length
    text += chip
    return { verdict: answersTo(mayTrust)[index]?.verdict ?? 'no', from, to: text.length }
  })
  return { text, who: who.length, answers }
}

const HOLDS = 'HAS THE MONITOR'
/** Whose light it is, when nobody was asked (REMOTE-24). */
export const holderText = (server: string): string => `${server} ${HOLDS}`
/** The same in so many columns: what does not fit into one line gets a second one, and loses its beginning. */
export function holderLines(server: string, cols: number): readonly string[] {
  const whole = holderText(server)
  return whole.length <= cols ? [whole] : [shorten(server, cols), HOLDS]
}

/** Draws it over one row of the grid. */
export function drawQuestion(grid: CellGrid, row: number, { text, who, answers }: QuestionLine): void {
  const start = row * grid.cols
  for (let col = 0; col < grid.cols; col += 1) put(grid, start + col, '', 0)
  write(grid, start, text)
  write(grid, start, text.slice(0, who), CellFlag.Bold)
  for (const { from, to } of answers) write(grid, start + from, text.slice(from, to), CellFlag.Inverse)
}
