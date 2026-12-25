import type { IMarker } from '@xterm/headless'

/** xterm moves every marker with every line that scrolls out of the buffer, so each of them costs. */
export const MAX_PROMPTS = 256

interface MarkedTerminal {
  readonly buffer: { readonly active: { readonly baseY: number; readonly cursorY: number } }
  registerMarker(cursorYOffset: number): IMarker | undefined
}

/** The lines on which the prompts begin that the user has answered (SHELL-09), the latest ones only. */
export class PromptHistory {
  private readonly terminal: MarkedTerminal
  private marks: IMarker[] = []

  constructor(terminal: MarkedTerminal) {
    this.terminal = terminal
  }

  add(line: number): void {
    const { baseY, cursorY } = this.terminal.buffer.active
    this.marks = this.marks.filter((mark) => !mark.isDisposed)
    // A prompt that is drawn again, or nothing but marks from a program that means no good.
    if (this.marks.some((mark) => mark.line === line)) return
    const mark = this.terminal.registerMarker(line - baseY - cursorY)
    if (mark === undefined) return
    this.marks.push(mark)
    if (this.marks.length > MAX_PROMPTS) this.marks.shift()?.dispose()
  }

  /** Lines of the buffer, in no order. */
  get lines(): readonly number[] {
    return this.marks.filter((mark) => !mark.isDisposed).map((mark) => mark.line)
  }

  clear(): void {
    for (const mark of this.marks) mark.dispose()
    this.marks = []
  }
}
