import type { IParser } from '@xterm/headless'
import type { CursorStyle } from '../contracts/cell-grid'

const CURSOR_VISIBLE = 25
const SGR_MOUSE = 1006
const SGR_PIXEL_MOUSE = 1016
const SYNCHRONIZED_OUTPUT = 2026
/** An application that never ends its update must not freeze the picture (TERM-07). */
const UPDATE_TIMEOUT = 1

const CURSOR_STYLES: readonly CursorStyle[] = ['block', 'underline', 'bar']

export interface PrivateModesHooks {
  readonly now: () => number
  /** Runs before anything of a synchronized update was applied. */
  readonly onUpdateBegin: () => void
  /** RIS: buffers, scrollback and modes start over. */
  readonly onReset: () => void
  readonly onReply: (reply: string) => void
}

/** Terminal state that @xterm/headless keeps to itself, followed through parser hooks. */
export class PrivateModes {
  cursorVisible = true
  cursorStyle: CursorStyle = 'block'
  cursorBlink = true
  sgrMouse = false
  private updateOpenedAt: number | null = null
  private readonly hooks: PrivateModesHooks

  constructor(parser: IParser, hooks: PrivateModesHooks) {
    this.hooks = hooks
    // A handler that returns false lets the terminal's own one run, too.
    parser.registerCsiHandler({ prefix: '?', final: 'h' }, (modes) => this.setModes(modes, true))
    parser.registerCsiHandler({ prefix: '?', final: 'l' }, (modes) => this.setModes(modes, false))
    parser.registerCsiHandler({ intermediates: ' ', final: 'q' }, ([style]) => this.setCursorStyle(style))
    parser.registerCsiHandler({ intermediates: '!', final: 'p' }, () => this.resetCursor())
    parser.registerCsiHandler({ prefix: '?', intermediates: '$', final: 'p' }, ([mode]) => this.answerModeQuery(mode))
    parser.registerEscHandler({ final: 'c' }, () => {
      this.resetCursor()
      this.sgrMouse = false
      hooks.onReset()
      return false
    })
  }

  /** True while an application is in the middle of a synchronized update. */
  isUpdating(): boolean {
    return this.updateOpenedAt !== null && this.hooks.now() - this.updateOpenedAt < UPDATE_TIMEOUT
  }

  private setModes(modes: readonly (number | number[])[], on: boolean): false {
    for (const mode of modes) {
      if (mode === CURSOR_VISIBLE) this.cursorVisible = on
      else if (mode === SGR_MOUSE) this.sgrMouse = on
      else if (mode === SYNCHRONIZED_OUTPUT) {
        if (on) this.hooks.onUpdateBegin()
        this.updateOpenedAt = on ? this.hooks.now() : null
      }
    }
    return false
  }

  /** xterm would claim to know mouse reports in pixels, which we cannot send. */
  private answerModeQuery(mode: number | number[] | undefined): boolean {
    if (mode !== SGR_PIXEL_MOUSE) return false
    this.hooks.onReply(`\x1b[?${SGR_PIXEL_MOUSE};0$y`)
    return true
  }

  /**
   * DECSCUSR. Mode 12 also claims to control blinking, but terminfo's "normal cursor" string contains
   * `CSI ? 12 l`, so obeying it would stop the blink for good after the first vim or less.
   */
  private setCursorStyle(style: number | number[] | undefined): false {
    const number = typeof style === 'number' ? style : 1
    if (number === 0) return this.resetCursorStyle()
    const shape = CURSOR_STYLES[Math.floor((number - 1) / 2)]
    if (shape !== undefined) {
      this.cursorStyle = shape
      this.cursorBlink = number % 2 === 1
    }
    return false
  }

  private resetCursorStyle(): false {
    this.cursorStyle = 'block'
    this.cursorBlink = true
    return false
  }

  private resetCursor(): false {
    this.cursorVisible = true
    this.updateOpenedAt = null
    return this.resetCursorStyle()
  }
}
