import type { IBuffer, IMarker } from '@xterm/headless'
import { contentSpan, type BufferPosition, type TextSpan } from './buffer-text'

/** xterm moves every marker with every line that scrolls out of the buffer, so each of them costs. */
export const MAX_PROMPTS = 256

interface MarkedTerminal {
  readonly cols: number
  readonly rows: number
  readonly buffer: { readonly active: IBuffer }
  registerMarker(cursorYOffset: number): IMarker | undefined
}

/** A prompt in the buffer, and where the output before it ends (exclusive). */
export interface PromptPlace {
  readonly line: number
  readonly outputEnd: BufferPosition
}

/** The rows of an output. `end` is exclusive; null for as far as anything is written. */
interface Output {
  readonly startLine: number
  readonly end: BufferPosition | null
}

interface AnsweredPrompt {
  mark: IMarker
  /** Rows from the end of the output before it down to the prompt, and the column, while the grid is this wide. */
  end: { readonly above: number; readonly col: number; readonly cols: number }
  /**
   * How many lines below the first one of the prompt the output of its command begins; null when none has started.
   * Whole lines and not rows, so that it stays right when the text is wrapped anew, without a marker of its own.
   */
  outputBelow: number | null
  /** The same as the command that was typed tells it, for a shell that says too late when it starts. */
  commandLines: number | null
  /** It was not dropped at the top of the scrollback, but went with the screen or the row that it stood on. */
  isErased: boolean
  /** The prompt is gone, and `mark` is where its command went on after it had cleared the screen. */
  isCleared: boolean
}

const isWrapped = (buffer: IBuffer, line: number): boolean => buffer.getLine(line)?.isWrapped === true

/** Lines of text that begin below `from`, down to the row `to`. */
function linesBetween(buffer: IBuffer, from: number, to: number): number {
  let lines = 0
  for (let line = from + 1; line <= to; line += 1) if (!isWrapped(buffer, line)) lines += 1
  return lines
}

/** The row in which the line begins that is so many lines below. */
function rowBelow(buffer: IBuffer, from: number, lines: number): number {
  let line = from
  for (let left = lines; left > 0 && line < buffer.length; ) {
    line += 1
    if (!isWrapped(buffer, line)) left -= 1
  }
  return line
}

/** The prompts that the user has answered (SHELL-09), and the output of their commands (INPUT-19); the latest ones only. */
export class PromptHistory {
  private readonly terminal: MarkedTerminal
  /** In the order in which they were answered. */
  private prompts: AnsweredPrompt[] = []
  /** That of the last command, be it still in the buffer or not. */
  private latest: AnsweredPrompt | null = null
  /** That of the command which has not ended yet. */
  private running: AnsweredPrompt | null = null
  /** The row of the screen where the running command goes on, once its prompt is erased. */
  private restart: number | null = null
  /** Those on the screen while rows are taken out of it. */
  private endangered: readonly AnsweredPrompt[] = []

  constructor(terminal: MarkedTerminal) {
    this.terminal = terminal
  }

  /** `commandEnd`: the last row of the command, if one was typed. */
  add({ line, outputEnd }: PromptPlace, commandEnd: number | null): void {
    const { cols } = this.terminal
    const { baseY, cursorY } = this.buffer
    const end = { above: line - outputEnd.line, col: outputEnd.col, cols }
    const commandLines = commandEnd === null ? null : linesBetween(this.buffer, line, commandEnd) + 1
    this.prompts = this.known
    // A prompt that is drawn again, or nothing but marks from a program that means no good.
    const same = this.prompts.find(({ mark }) => mark.line === line)
    if (same !== undefined) {
      same.end = end
      same.outputBelow = null
      same.commandLines = commandLines
      same.isCleared = false
      this.running = same
      return
    }
    const mark = this.terminal.registerMarker(line - baseY - cursorY)
    if (mark === undefined) return
    this.running = { mark, end, outputBelow: null, commandLines, isErased: false, isCleared: false }
    this.prompts.push(this.running)
    if (this.prompts.length > MAX_PROMPTS) this.prompts.shift()?.mark.dispose()
  }

  /** The command of the last prompt starts, or has started when the shell `isLate` to say so. */
  started(isLate: boolean): void {
    const last = this.prompts.at(-1)
    if (last?.outputBelow !== null) return
    const { baseY, cursorX, cursorY } = this.buffer
    const untilNow = last.mark.isDisposed ? 0 : linesBetween(this.buffer, last.mark.line, baseY + cursorY) + (cursorX > 0 ? 1 : 0)
    last.outputBelow = isLate ? last.commandLines ?? untilNow : untilNow
    this.latest = last
  }

  /** The command of the last prompt has ended. */
  finished(): void {
    this.running = null
  }

  /** Call before a part of the screen is erased as `CSI how J` does it. The marks in it vanish with their rows. */
  erasing(how: number): void {
    const { baseY, cursorY, type } = this.buffer
    if (type === 'alternate') return
    const [from, to] = how === 0 ? [cursorY + 1, Infinity] : how === 1 ? [0, cursorY - 1] : how === 2 ? [0, Infinity] : [0, -1]
    for (const prompt of this.prompts) {
      const row = prompt.mark.line - baseY
      if (prompt.mark.isDisposed || row < from || row > to) continue
      prompt.isErased = true
      if (prompt === this.running) this.restart = how === 2 ? 0 : cursorY
    }
  }

  /** Call after it: whoever clears the screen and goes on has its output begin there. */
  erased(): void {
    const { restart, running, terminal } = this
    this.restart = null
    if (restart === null || running === null) return
    const mark = terminal.registerMarker(restart - this.buffer.cursorY)
    if (mark === undefined) return
    Object.assign(running, { mark, end: { above: 0, col: 0, cols: terminal.cols }, outputBelow: 0, isErased: false, isCleared: true })
    this.latest = running
  }

  /** Call before rows are taken out of the screen, or pushed out of a part of it. */
  removing(): void {
    const { baseY } = this.buffer
    this.endangered = this.prompts.filter(({ mark }) => !mark.isDisposed && mark.line >= baseY)
  }

  /** Call after it. */
  removed(): void {
    for (const prompt of this.endangered) prompt.isErased ||= prompt.mark.isDisposed
    this.endangered = []
  }

  /** Lines of the buffer, in no order. */
  get lines(): readonly number[] {
    return this.prompts.filter(({ mark, isCleared }) => !mark.isDisposed && !isCleared).map(({ mark }) => mark.line)
  }

  /**
   * The output of the command at a line of the buffer, or of the last one for null. `editing`: the prompt that the user
   * has not answered yet.
   */
  output(at: number | null, editing: PromptPlace | null): TextSpan | null {
    const output = this.find(at, editing)
    if (output === null) return null
    const { startLine } = output
    const end = output.end ?? this.lastWritten
    // An end at the beginning of a row is the end of the row before.
    const endLine = end.col === 0 ? end.line - 1 : end.line
    if (endLine < startLine) return null
    return { startLine, startCol: 0, endLine, endCol: end.col === 0 ? this.buffer.getLine(endLine)?.length ?? 0 : end.col }
  }

  /**
   * Whether output() finds anything for the last command. When a running one has filled more rows than the screen has,
   * it does not look whether all of them are blank (NFR-09).
   */
  hasOutput(editing: PromptPlace | null): boolean {
    const output = this.find(null, editing)
    if (output === null) return false
    return (output.end === null && this.buffer.length - output.startLine > this.terminal.rows) || this.output(null, editing) !== null
  }

  private find(at: number | null, editing: PromptPlace | null): Output | null {
    const { buffer } = this
    if (at !== null && editing !== null && at >= editing.line) return null
    const { known } = this
    const [first] = known
    // The beginning of a long output may be gone already, and its prompt with it.
    const places = known
      .map((prompt) => ({ prompt, line: prompt === first && prompt.mark.isDisposed ? -1 : prompt.mark.line }))
      .sort((one, other) => one.line - other.line)
    const index = places.findLastIndex(({ prompt, line }) => (at === null ? prompt === this.latest : line <= at))
    const place = places[index]
    if (place === undefined || place.prompt.outputBelow === null) return null
    const startLine = place.line < 0 ? 0 : rowBelow(buffer, place.line, place.prompt.outputBelow)
    const next = places[index + 1]
    return { startLine, end: next !== undefined ? this.endBefore(next.prompt) : editing?.outputEnd ?? null }
  }

  clear(): void {
    for (const { mark } of this.prompts) mark.dispose()
    this.prompts = []
    this.latest = null
    this.running = null
  }

  /** Those in the buffer, and before them the last one that was dropped at its top. */
  private get known(): AnsweredPrompt[] {
    const firstKept = this.prompts.findIndex(({ mark }) => !mark.isDisposed)
    const gone = firstKept < 0 ? this.prompts : this.prompts.slice(0, firstKept)
    const dropped = gone.findLast(({ isErased }) => !isErased)
    const kept = this.prompts.filter(({ mark }) => !mark.isDisposed)
    return dropped === undefined ? kept : [dropped, ...kept]
  }

  private get buffer(): IBuffer {
    return this.terminal.buffer.active
  }

  private endBefore({ mark: { line }, end }: AnsweredPrompt): BufferPosition {
    // Wrapped anew, only the row of the prompt is still known.
    return end.cols === this.terminal.cols ? { line: line - end.above, col: end.col } : { line, col: 0 }
  }

  /** Behind the last row with anything on it. */
  private get lastWritten(): BufferPosition {
    const { endLine, endCol } = contentSpan(this.buffer) ?? { endLine: 0, endCol: 0 }
    return { line: endLine, col: endCol }
  }
}
