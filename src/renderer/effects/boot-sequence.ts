export interface BootInfo {
  readonly version: string
  readonly shell: string
  readonly cols: number
  readonly rows: number
  readonly gpu: string
}

export interface BootSequence {
  /** Seconds. */
  readonly duration: number
  /** Everything typed out after `elapsed` seconds; each result begins with the previous one. */
  textUntil(elapsed: number): string
}

interface Chunk {
  readonly at: number
  readonly text: string
}

const DURATION = 1.8
const FIRST_AT = 0.2
const HEADER_PAUSE = 0.2
const ROW_PERIOD = 0.18
const ANSWER_DELAY = 0.09
const MAX_WIDTH = 46

const BOLD = '\x1b[1m'
const DIM = '\x1b[2m'
const RESET = '\x1b[0m'

/** Facts come from outside: keep printable ASCII only, so none of them can steer the terminal. */
const clean = (value: string): string => value.replace(/[^\x20-\x7e]/g, '').trim().toUpperCase() || 'UNLISTED'

/** A label, then after a moment its answer, joined by leader dots when there is room. */
function checkRow(label: string, value: string, width: number, at: number): Chunk[] {
  const dots = width - label.length - value.length - 2
  if (dots < 1) {
    return [{ at, text: `${`${label} ${value}`.slice(0, width)}\r\n` }]
  }
  return [
    { at, text: `${label} ${DIM}${'.'.repeat(dots)}${RESET}` },
    { at: at + ANSWER_DELAY, text: ` ${value}\r\n` },
  ]
}

/** The self-test of a machine that never existed (FX-01). */
export function createBootSequence(info: BootInfo): BootSequence {
  const width = Math.max(1, Math.min(MAX_WIDTH, info.cols - 1))
  const checks: readonly (readonly [string, string])[] = [
    ['TUBE HEATER', 'NOMINAL'],
    ['DISPLAY MATRIX', `${info.cols} X ${info.rows}`],
    ['RASTER UNIT', clean(info.gpu)],
    ['COMMAND INTERPRETER', clean(info.shell)],
    ['KEY CIRCUITS', 'ANSWERING'],
  ]
  const header = `RETRO-TERM ${clean(info.version)}  SELF TEST`.slice(0, width)
  const firstRowAt = FIRST_AT + HEADER_PAUSE
  const closing = 'ALL STATIONS ANSWER. STANDING BY.'
  const chunks: readonly Chunk[] = [
    { at: FIRST_AT, text: `${BOLD}${header}${RESET}\r\n\r\n` },
    ...checks.flatMap(([label, value], index) => checkRow(label, value, width, firstRowAt + index * ROW_PERIOD)),
    {
      at: firstRowAt + checks.length * ROW_PERIOD + 0.1,
      text: `\r\n${closing.length <= width ? closing : 'READY.'.slice(0, width)}\r\n`,
    },
  ]

  return {
    duration: DURATION,
    textUntil: (elapsed) =>
      chunks
        .filter((chunk) => chunk.at <= elapsed)
        .map((chunk) => chunk.text)
        .join(''),
  }
}
