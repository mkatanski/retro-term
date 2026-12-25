export interface Facts {
  readonly count: number
  /** Busy cores. */
  readonly load: number
  readonly idleSeconds: number
}

/** A piece of text on the screen. */
export interface Slot {
  readonly col: number
  readonly row: number
  readonly text: string
}

const LONGEST_IDLE = 100 * 3600 - 1
const two = (value: number): string => String(value).padStart(2, '0')

export function formatIdle(seconds: number): string {
  const whole = Math.floor(Number.isNaN(seconds) ? 0 : Math.min(LONGEST_IDLE, Math.max(0, seconds)))
  const hours = Math.floor(whole / 3600)
  const rest = `${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`
  return hours > 0 ? `${hours}:${rest}` : rest
}

/** Three figures. */
export function formatLoad(load: number): string {
  const value = Number.isNaN(load) ? 0 : Math.min(999, Math.max(0, load))
  return value < 10 ? value.toFixed(2) : value < 100 ? value.toFixed(1) : String(Math.round(value))
}

/** Cells that stay empty between two texts on a row. */
const BETWEEN = 2

function rowOf(row: number, left: string, right: string, cols: number): Slot[] {
  if (left.length > cols) return []
  const first: Slot = { col: 0, row, text: left }
  return left.length + BETWEEN + right.length > cols ? [first] : [first, { col: cols - right.length, row, text: right }]
}

/** The legend in the four corners; on a small screen the right-hand ones and then the lower ones go. */
export function legendSlots({ count, load, idleSeconds }: Facts, cols: number, rows: number): Slot[] {
  if (rows < 1) return []
  const top = rowOf(0, `${count} ${count === 1 ? 'PROCESS' : 'PROCESSES'}`, `LOAD ${formatLoad(load)}`, cols)
  return rows < 2 ? top : [...top, ...rowOf(rows - 1, `IDLE ${formatIdle(idleSeconds)}`, 'RINGS % CPU', cols)]
}
