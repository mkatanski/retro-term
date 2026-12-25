import type { Unsubscribe } from '@shared/ipc'
import { DEFAULT_SETTINGS, type PhosphorId } from '@shared/settings'
import type { IBufferCell } from '@xterm/headless'
import { Terminal } from '@xterm/headless/lib-headless/xterm-headless.mjs'
import type { CellGrid, CursorState } from '../contracts/cell-grid'
import type { CellArrays } from './cells'
import { parseClipboardRequest } from './clipboard-request'
import { answerColorQuery } from './color-query'
import { FlashBudget } from './flash-budget'
import { KeyboardProtocol } from './keyboard-protocol'
import { LinkStore } from './link-store'
import { Listeners } from './listeners'
import type { MouseMode, TerminalModes } from './modes'
import { keepLinksIn } from './osc-links'
import { drawPreedit } from './preedit'
import { PrivateModes } from './private-modes'
import { PromptHistory } from './prompt-history'
import { PromptStart } from './prompt-start'
import { QueryTerminators } from './query-terminators'
import { limitRepeats } from './repeat-limit'
import { parseFolder, type ReportedFolder } from './reported-folder'
import { ScreenCapture, type CaptureOptions } from './screen-capture'
import { Selection } from './selection'
import { ShellMarks } from './shell-marks'
import { SoftWraps } from './soft-wraps'
import { plainTitle } from './title'
import { useUnicode11 } from './unicode'
import { repairXterm } from './xterm-repairs'

export interface TerminalSessionOptions {
  readonly cols: number
  readonly rows: number
  /** Lines kept above the screen. */
  readonly scrollback?: number
  /** Seconds, on the clock of RenderInput.time. */
  readonly now: () => number
  /** Asked before a larger piece of fresh text flashes (NFR-08). */
  readonly mayFlash: (time: number) => boolean
}

export type TerminalEngine = Pick<Terminal, 'parser' | 'buffer' | 'registerMarker' | 'cols' | 'rows' | 'options' | 'onWriteParsed'>

const DEFAULT_SCROLLBACK = 10_000
/** xterm cannot place a wide character in fewer columns. */
const MIN_COLS = 2
/**
 * Characters parsed in one go. xterm only stops for the rest of the app between two writes, and a chunk from the PTY
 * may hold work for a second: frames and keys must not wait for all of it (NFR-09).
 */
const MOST_AT_ONCE = 2048

const MOUSE_MODES: Readonly<Record<Terminal['modes']['mouseTrackingMode'], MouseMode>> = {
  none: 'none', x10: 'x10', vt200: 'normal', drag: 'button', any: 'any',
}

/** The state of one terminal: parses what the PTY sends and shows it as a CellGrid and a cursor. */
export class TerminalSession {
  readonly selection: Selection
  /** Where the links of OSC 8 lead. */
  readonly links = new LinkStore()
  private readonly now: () => number
  private readonly terminal: Terminal
  private readonly resizeTerminal: (cols: number, rows: number) => void
  private readonly privateModes: PrivateModes
  private readonly keyboard: KeyboardProtocol
  private readonly queryTerminators = new QueryTerminators()
  private readonly softWraps = new SoftWraps()
  private readonly promptStart: PromptStart
  private readonly prompts: PromptHistory
  private readonly flashBudget: FlashBudget
  private readonly workCell: IBufferCell
  private readonly captureHooks: Pick<CaptureOptions, 'overlay' | 'selectedColumns'>
  private readonly input$ = new Listeners<string>()
  private readonly bell$ = new Listeners()
  private readonly title$ = new Listeners<string>()
  private readonly clipboard$ = new Listeners<string>()
  private readonly commandStart$ = new Listeners()
  private readonly commandFinished$ = new Listeners<number>()
  private screen: ScreenCapture
  private reportedFolder: ReportedFolder | null = null
  private currentCursor: CursorState = { col: 0, row: 0, visible: true, style: 'block', blink: true, focused: true, movedAt: 0 }
  private focused = true
  private phosphor: PhosphorId = DEFAULT_SETTINGS.phosphor
  private preedit = ''
  /** Cell behind the text in composition. */
  private preeditEnd = 0
  /** Something happened since the last capture. */
  private dirty = true
  /** The next capture shows old text in new places. */
  private quiet = false
  /** clear() waits for output that has not been parsed yet. */
  private clearing = false
  /** A capture changed the picture since the last sync(). */
  private changed = false
  /** A picture was already saved from a synchronized update since the last sync(). */
  private savedFromUpdate = false

  constructor({ cols, rows, scrollback = DEFAULT_SCROLLBACK, now, mayFlash }: TerminalSessionOptions) {
    this.now = now
    this.flashBudget = new FlashBudget(mayFlash)
    this.terminal = new Terminal({ cols, rows, scrollback, allowProposedApi: true })
    this.resizeTerminal = repairXterm(this.terminal)
    useUnicode11(this.terminal)
    this.workCell = this.terminal.buffer.active.getNullCell()
    this.screen = new ScreenCapture(this.terminal.cols, this.terminal.rows, 0, this.flashBudget)
    this.selection = new Selection(this.terminal, () => { this.dirty = true })
    this.captureHooks = {
      overlay: (cells) => { this.drawPreedit(cells) },
      selectedColumns: (line, columns) => this.selection.columns(line, columns),
    }
    this.privateModes = new PrivateModes(this.terminal.parser, {
      now,
      onUpdateBegin: () => { this.saveFromUpdate() },
      onReset: () => {
        this.links.clear()
        this.prompts.clear()
        this.promptStart.forget()
        this.startOver()
      },
      onReply: (reply) => { this.send(reply) },
    })
    this.keyboard = new KeyboardProtocol(this.terminal, (reply) => { this.send(reply) })
    limitRepeats(this.terminal)
    keepLinksIn(this.links, this.terminal)
    this.prompts = new PromptHistory(this.terminal)
    this.promptStart = new PromptStart(this.terminal, (line) => { this.prompts.add(line) })
    this.terminal.buffer.onBufferChange(() => { this.startOver() })
    this.terminal.onData((data) => { this.input$.emit(data) })
    this.terminal.onBell(() => { this.bell$.emit() })
    this.terminal.onTitleChange((title) => { this.title$.emit(plainTitle(title)) })
    this.followOscSequences()
  }

  /**
   * For modules that understand further sequences or follow lines of the buffer, such as pictures and calls.
   * They may register parser handlers and markers, and read; writing is up to the session.
   */
  get engine(): TerminalEngine {
    return this.terminal
  }

  /** Replaced on resize. */
  get grid(): CellGrid {
    return this.screen.grid
  }

  get cursor(): CursorState {
    return this.currentCursor
  }

  get modes(): TerminalModes {
    const { mouseTrackingMode, bracketedPasteMode, applicationCursorKeysMode, sendFocusMode } = this.terminal.modes
    return {
      mouse: MOUSE_MODES[mouseTrackingMode],
      sgrMouse: this.privateModes.sgrMouse,
      bracketedPaste: bracketedPasteMode,
      applicationCursor: applicationCursorKeysMode,
      alternateScreen: this.isAlternateScreen,
      focusEvents: sendFocusMode,
      keyboardFlags: this.keyboard.flags,
    }
  }

  /** Where the shell last said it is (OSC 7), be it on this machine or on another one. */
  get folder(): ReportedFolder | null {
    return this.reportedFolder
  }

  /** The program is in the middle of a synchronized update: the buffer is ahead of `grid`, which shows the last whole picture. */
  get isUpdating(): boolean {
    return this.privateModes.isUpdating()
  }

  /** True while sync() still has something to show, possibly later: keep calling it. */
  get pending(): boolean {
    return this.dirty || this.changed || this.clearing
  }

  /** Parses output of the PTY. `parsed` runs once all of `data` has been processed. */
  write(data: string, parsed?: () => void): void {
    this.queryTerminators.watch(data)
    const text = this.softWraps.keep(data)
    const parsedPart = (): void => { this.dirty = true }
    let from = 0
    for (; from + MOST_AT_ONCE < text.length; from += MOST_AT_ONCE) this.terminal.write(text.slice(from, from + MOST_AT_ONCE), parsedPart)
    this.terminal.write(text.slice(from), () => {
      parsedPart()
      parsed?.()
    })
  }

  /** Sends what the user typed to the PTY and returns to the bottom of the scrollback. */
  input(data: string): void {
    const { baseY, viewportY } = this.terminal.buffer.active
    if (viewportY !== baseY) this.markScrolled()
    this.promptStart.typed(data)
    this.terminal.input(data)
  }

  /** Sends something the user did not type, such as a mouse report: the view stays where it is. */
  send(data: string): void {
    if (data !== '') this.terminal.input(data, false)
  }

  /** Brings `grid` and `cursor` up to date. Call once per frame; true when anything visible changed. */
  sync(): boolean {
    if (this.dirty && !this.privateModes.isUpdating()) this.capture()
    const { changed } = this
    this.changed = false
    this.savedFromUpdate = false
    return changed
  }

  resize(cols: number, rows: number): void {
    const width = Math.max(MIN_COLS, Math.floor(cols))
    const height = Math.max(1, Math.floor(rows))
    if (width === this.terminal.cols && height === this.terminal.rows) return
    this.selection.clear()
    this.resizeTerminal(width, height)
    this.screen = new ScreenCapture(width, height, this.grid.revision + 1, this.flashBudget)
    this.quiet = true
    this.capture()
    this.changed = true
  }

  setFocused(focused: boolean): void {
    if (focused === this.focused) return
    this.focused = focused
    this.dirty = true
    if (this.terminal.modes.sendFocusMode) this.send(focused ? '\x1b[I' : '\x1b[O')
  }

  /** The preset whose colours the terminal reports to applications that ask. */
  setPhosphor(phosphor: PhosphorId): void {
    this.phosphor = phosphor
  }

  /** Text in composition: drawn at the cursor, never part of the buffer. '' ends it. */
  setPreedit(text: string): void {
    if (text === this.preedit) return
    this.preedit = text
    this.dirty = true
    if (text !== '') this.scrollToBottom()
  }

  /** Negative numbers scroll towards older lines. */
  scrollLines(lines: number): void {
    const before = this.terminal.buffer.active.viewportY
    this.terminal.scrollLines(Math.trunc(lines))
    if (this.terminal.buffer.active.viewportY !== before) this.markScrolled()
  }

  scrollToBottom(): void {
    const { baseY, viewportY } = this.terminal.buffer.active
    this.scrollLines(baseY - viewportY)
  }

  /**
   * Brings the prompt before or after the top row to the top row (SHELL-09). Behind the last prompt comes the bottom.
   * Nothing happens before the first one, nor in a full-screen program.
   */
  jumpToPrompt(direction: 1 | -1): void {
    if (this.isAlternateScreen) return
    const { viewportY } = this.terminal.buffer.active
    const { markedLine } = this.promptStart
    const beyond = [...this.prompts.lines, ...(markedLine === null ? [] : [markedLine])].filter((line) => (line - viewportY) * direction > 0)
    if (beyond.length > 0) this.scrollLines((direction === 1 ? Math.min(...beyond) : Math.max(...beyond)) - viewportY)
    else if (direction === 1) this.scrollToBottom()
  }

  /**
   * Drops everything above the prompt, once all output so far has been parsed. The prompt keeps its height, because
   * the shell goes on counting rows from its start. A full-screen program would not know, so it is left alone.
   */
  clear(): void {
    if (this.isAlternateScreen) return
    this.selection.clear()
    this.clearing = true
    this.terminal.write('', () => {
      const { baseY, cursorY } = this.terminal.buffer.active
      const above = Math.min(cursorY, Math.max(0, this.promptStart.line - baseY))
      const moveUp = above > 0 ? `\x1b[${above}S\x1b[${above}A` : ''
      this.terminal.write(`${moveUp}\x1b[3J`, () => {
        this.clearing = false
        this.markScrolled()
      })
    })
  }

  selectAll(): void {
    this.selection.all()
  }

  /** Everything that must go to the PTY: typed text and the terminal's own replies. */
  onInput(listener: (data: string) => void): Unsubscribe {
    return this.input$.add(listener)
  }

  onBell(listener: () => void): Unsubscribe {
    return this.bell$.add(listener)
  }

  /** Plain text; '' when the application withdraws its title. */
  onTitle(listener: (title: string) => void): Unsubscribe {
    return this.title$.add(listener)
  }

  /** A program wants this on the clipboard: see decodeClipboard(). Whether it gets there is up to the listener. */
  onClipboard(listener: (encoded: string) => void): Unsubscribe {
    return this.clipboard$.add(listener)
  }

  onCommandStart(listener: () => void): Unsubscribe {
    return this.commandStart$.add(listener)
  }

  onCommandFinished(listener: (exitCode: number) => void): Unsubscribe {
    return this.commandFinished$.add(listener)
  }

  dispose(): void {
    for (const listeners of [this.input$, this.bell$, this.title$, this.clipboard$, this.commandStart$, this.commandFinished$]) listeners.clear()
    this.terminal.dispose()
  }

  private get isAlternateScreen(): boolean {
    return this.terminal.buffer.active.type === 'alternate'
  }

  private followOscSequences(): void {
    const { parser } = this.terminal
    const marks = new ShellMarks({
      onPrompt: () => { this.promptStart.begin() },
      onStart: () => {
        this.promptStart.end()
        this.commandStart$.emit()
      },
      onFinished: (exitCode) => {
        // A program that died did not take its flags along, and the shell would get keys it cannot read.
        this.keyboard.forget()
        this.commandFinished$.emit(exitCode)
      },
    })
    parser.registerOscHandler(133, (data) => {
      marks.handle(data)
      return true
    })
    parser.registerOscHandler(7, (data) => {
      this.reportedFolder = parseFolder(data)
      return true
    })
    parser.registerOscHandler(52, (data) => {
      const encoded = parseClipboardRequest(data)
      if (encoded !== null) this.clipboard$.emit(encoded)
      return true
    })
    for (const number of [10, 11]) {
      parser.registerOscHandler(number, (data) => {
        this.send(answerColorQuery(number, data, this.phosphor, this.queryTerminators.next()))
        return true
      })
    }
  }

  private markScrolled(): void {
    this.dirty = true
    this.quiet = true
  }

  /** The buffer was replaced by another one. */
  private startOver(): void {
    this.selection.clear()
    this.markScrolled()
  }

  /**
   * Keeps the whole picture that a synchronized update is about to take apart. Once per frame is enough,
   * and an application that is always mid-update still gets its finished pictures shown.
   */
  private saveFromUpdate(): void {
    if (this.savedFromUpdate) return
    this.capture()
    this.savedFromUpdate = true
  }

  private capture(): void {
    const time = this.now()
    this.selection.validate()
    const screenChanged = this.screen.capture(this.terminal.buffer.active, this.workCell, { time, quiet: this.quiet, ...this.captureHooks })
    const cursorChanged = this.updateCursor(time)
    if (cursorChanged && !screenChanged) this.grid.revision += 1
    if (cursorChanged || screenChanged) this.changed = true
    this.dirty = false
    this.quiet = false
  }

  /** Row of the cursor on the screen; past the last one when the user has scrolled up. */
  private get cursorRow(): number {
    const { baseY, cursorY, viewportY } = this.terminal.buffer.active
    return baseY + cursorY - viewportY
  }

  private drawPreedit(cells: CellArrays): void {
    if (this.preedit === '' || this.cursorRow >= cells.rows) return
    const col = Math.min(this.terminal.buffer.active.cursorX, cells.cols - 1)
    this.preeditEnd = Math.min(drawPreedit(cells, this.preedit, this.cursorRow * cells.cols + col), cells.chars.length - 1)
  }

  private updateCursor(time: number): boolean {
    const { cols, rows } = this.grid
    const { cursorBlink: blink, cursorStyle: style, cursorVisible } = this.privateModes
    const composing = this.preedit !== '' && this.cursorRow < rows
    const col = composing ? this.preeditEnd % cols : Math.min(this.terminal.buffer.active.cursorX, cols - 1)
    const row = composing ? Math.floor(this.preeditEnd / cols) : this.cursorRow
    const visible = cursorVisible && row < rows
    const { focused } = this
    const { currentCursor: previous } = this
    if (col === previous.col && row === previous.row && visible === previous.visible
      && style === previous.style && blink === previous.blink && focused === previous.focused) return false
    this.currentCursor = { col, row, visible, style, blink, focused, movedAt: time }
    return true
  }
}
