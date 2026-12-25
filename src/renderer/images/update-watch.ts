import type { IDisposable, IParser } from '@xterm/headless'

const SYNCHRONIZED_OUTPUT = 2026
/** The text is shown again after this many seconds, finished or not (terminal/private-modes.ts). */
const TIMEOUT = 1

/** Knows when a program is in the middle of a synchronized update: until its end, nothing of it may show (TERM-07). */
export class UpdateWatch {
  private readonly handlers: IDisposable[]
  private openedAt: number | null = null

  /** `onBegin` runs before anything of the update was applied. */
  constructor(parser: IParser, now: () => number, onBegin: () => void) {
    const end = (): false => {
      this.openedAt = null
      return false
    }
    this.handlers = [
      parser.registerCsiHandler({ prefix: '?', final: 'h' }, (modes) => {
        if (!modes.includes(SYNCHRONIZED_OUTPUT)) return false
        onBegin()
        this.openedAt = now()
        return false
      }),
      parser.registerCsiHandler({ prefix: '?', final: 'l' }, (modes) => modes.includes(SYNCHRONIZED_OUTPUT) && end()),
      parser.registerCsiHandler({ intermediates: '!', final: 'p' }, end),
      parser.registerEscHandler({ final: 'c' }, end),
    ]
  }

  isUpdating(t: number): boolean {
    return this.openedAt !== null && t - this.openedAt < TIMEOUT
  }

  dispose(): void {
    for (const handler of this.handlers) handler.dispose()
  }
}
