import type { CellPosition } from '../terminal/cell-position'
import type { TerminalSession } from '../terminal/terminal-session'
import { encodeKey, type KeyLike } from './encode-key'
import { encodeMouse, type MouseLike } from './encode-mouse'
import { gridPosition, pointToCell, type ScreenGeometry } from './point-to-cell'
import { WheelSteps } from './wheel-steps'

export interface PointerLinks {
  /** The target of the link that this press is meant for: Cmd is held, and there is one. */
  pressed(event: MouseEvent): string | null
  open(target: string): void
}

/** What a click selects: nothing yet, and what stands around it. `output`: all that a command has printed (INPUT-19). */
export type PressedUnit = 'character' | 'word' | 'line' | 'output'

/** Somebody who reads the text with the mouse instead of the terminal: copy mode (SEL-05). Cells are those of the screen. */
export interface PointerReader {
  press(cell: CellPosition, unit: PressedUnit): void
  extend(cell: CellPosition): void
  /** Negative numbers towards older lines. */
  scroll(lines: number): void
}

export interface PointerInputOptions {
  readonly surface: HTMLElement
  readonly session: TerminalSession
  readonly geometry: () => ScreenGeometry
  readonly onActivity: (kind: 'pointer') => void
  readonly focus: () => void
  readonly links: PointerLinks
  /** Null while the mouse is for the terminal and its program. */
  readonly reader: () => PointerReader | null
  readonly onMenu: (event: MouseEvent) => void
  /** A selection of the terminal was made, and the button let go. */
  readonly onSelected: () => void
  /** Aborting it removes every listener and stops scrolling. */
  readonly signal: AbortSignal
}

export interface AttachedPointer {
  /** A button is held, and the program gets it all. */
  readonly isReporting: boolean
}

type Button = Exclude<MouseLike['button'], null>

/** What the pressed button does until it is released. */
type Gesture =
  | { readonly kind: 'select'; readonly from: CellPosition; moved: boolean; lastEvent: MouseEvent }
  | { readonly kind: 'report'; button: Button }
  /** Opens it, unless it turns into a drag. */
  | { readonly kind: 'link'; readonly target: string; readonly from: CellPosition }

const AUTO_SCROLL_INTERVAL = 50
/** Rows past the edge before a drag scrolls, so that selecting the first or last row does not. */
const AUTO_SCROLL_SLACK = 0.5
const AUTO_SCROLL_MAX_LINES = 5

const arrowKey = (key: 'ArrowUp' | 'ArrowDown'): KeyLike => ({
  key, code: key, keyCode: 0, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, isComposing: false,
})

const isSameCell = (a: CellPosition | null, b: CellPosition): boolean => a?.col === b.col && a.row === b.row

/** By the number of clicks. */
const UNITS: readonly PressedUnit[] = ['character', 'word', 'line']

const isPlainClick = (event: MouseEvent): boolean =>
  event.type !== 'mousemove' && event.detail <= 1 && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey

const isButton = (button: number): button is Button => button === 0 || button === 1 || button === 2

/** Selecting, mouse reports, links, the menu and the wheel (INPUT-05, INPUT-08, INPUT-09, INPUT-12, INPUT-16, LINK-02). */
export function attachPointer({ surface, session, geometry, onActivity, focus, links, reader, onMenu, onSelected, signal }: PointerInputOptions): AttachedPointer {
  const wheelSteps = new WheelSteps()
  let gesture: Gesture | null = null
  let reportedCell: CellPosition | null = null
  let autoScrollTimer: ReturnType<typeof setInterval> | undefined

  const cellAt = (event: MouseEvent): CellPosition => {
    return pointToCell({ x: event.clientX, y: event.clientY }, geometry())
  }

  const encode = (event: MouseEvent, action: MouseLike['action'], button: MouseLike['button']): string => {
    const { shiftKey, altKey, ctrlKey } = event
    return encodeMouse({ action, button, ...cellAt(event), shiftKey, altKey, ctrlKey }, session.modes) ?? ''
  }

  const report = (event: MouseEvent, action: MouseLike['action'], button: MouseLike['button']): void => {
    const cell = cellAt(event)
    if (action === 'move' && isSameCell(reportedCell, cell)) return
    reportedCell = cell
    session.send(encode(event, action, button))
  }

  /** A program that asked for the mouse gets it, unless Shift is held. */
  const isForProgram = (event: MouseEvent): boolean => reader() === null && session.modes.mouse !== 'none' && !event.shiftKey

  const press = (cell: CellPosition, unit: PressedUnit): void => {
    const reading = reader()
    const { selection } = session
    if (reading !== null) reading.press(cell, unit)
    else if (unit === 'character') selection.start(cell)
    else if (unit === 'word') selection.word(cell)
    else if (unit === 'line') selection.line(cell)
    else session.selectOutput(cell)
  }
  const extend = (cell: CellPosition): void => { (reader() ?? session.selection).extend(cell) }
  const scroll = (lines: number): void => {
    const reading = reader()
    if (reading === null) session.scrollLines(lines)
    else reading.scroll(lines)
  }

  const startSelection = (event: MouseEvent): void => {
    const cell = cellAt(event)
    const unit = UNITS[(Math.max(1, event.detail) - 1) % UNITS.length] ?? 'character'
    press(cell, unit === 'line' && event.metaKey ? 'output' : unit)
    gesture = { kind: 'select', from: cell, moved: false, lastEvent: event }
  }

  /** Lines per tick while the pointer is held above (negative) or below the grid. */
  const autoScrollLines = (event: MouseEvent): number => {
    const shown = geometry()
    const { metrics } = shown
    const { row } = gridPosition({ x: event.clientX, y: event.clientY }, shown)
    if (row < -AUTO_SCROLL_SLACK) return Math.max(-AUTO_SCROLL_MAX_LINES, Math.floor(row))
    if (row > metrics.rows + AUTO_SCROLL_SLACK) return Math.min(AUTO_SCROLL_MAX_LINES, Math.ceil(row - metrics.rows))
    return 0
  }

  const stopAutoScroll = (): void => {
    clearInterval(autoScrollTimer)
    autoScrollTimer = undefined
  }

  const scrollSelection = (): void => {
    if (gesture?.kind !== 'select') return
    scroll(autoScrollLines(gesture.lastEvent))
    extend(cellAt(gesture.lastEvent))
  }

  const dragSelection = (event: MouseEvent, selecting: Extract<Gesture, { kind: 'select' }>): void => {
    const cell = cellAt(event)
    selecting.lastEvent = event
    if (!selecting.moved && isSameCell(selecting.from, cell) && autoScrollLines(event) === 0) return
    selecting.moved = true
    extend(cell)
    if (autoScrollLines(event) === 0) stopAutoScroll()
    else autoScrollTimer ??= setInterval(scrollSelection, AUTO_SCROLL_INTERVAL)
  }

  const dragFromLink = (event: MouseEvent, from: CellPosition): void => {
    if (isSameCell(from, cellAt(event))) return
    press(from, 'character')
    const selecting = { kind: 'select' as const, from, moved: false, lastEvent: event }
    gesture = selecting
    dragSelection(event, selecting)
  }

  const endGesture = (): void => {
    gesture = null
    stopAutoScroll()
  }

  const letGo = (event: MouseEvent): void => {
    const selecting = gesture?.kind === 'select' && reader() === null ? gesture : null
    endGesture()
    if (selecting === null) return
    if (!session.selection.isEmpty) onSelected()
    else if (!selecting.moved && isPlainClick(event) && isPlainClick(selecting.lastEvent) && session.modes.mouse === 'none') session.clickCommand(selecting.from)
  }

  surface.addEventListener('mousedown', (event) => {
    // Keeps the browser from moving the focus or starting a selection of its own.
    event.preventDefault()
    focus()
    const { button } = event
    if (!isButton(button) || (gesture !== null && gesture.kind !== 'report')) return
    onActivity('pointer')
    const target = button === 0 && !event.ctrlKey ? links.pressed(event) : null
    if (target !== null) {
      gesture = { kind: 'link', target, from: cellAt(event) }
    } else if (isForProgram(event)) {
      gesture = { kind: 'report', button }
      report(event, 'press', button)
    } else if (button === 0 && !event.ctrlKey) {
      startSelection(event)
    }
  }, { signal })

  // On the window, because a drag goes on outside the glass.
  window.addEventListener('mousemove', (event) => {
    if (gesture === null) return
    if (event.buttons === 0) {
      if (gesture.kind === 'report') report(event, 'release', gesture.button)
      letGo(event)
    } else if (gesture.kind === 'report') {
      report(event, 'move', gesture.button)
    } else if (gesture.kind === 'link') {
      dragFromLink(event, gesture.from)
    } else {
      dragSelection(event, gesture)
    }
  }, { signal })

  window.addEventListener('mouseup', (event) => {
    if (gesture === null || !isButton(event.button)) return
    if (gesture.kind === 'report') report(event, 'release', event.button)
    else if (event.button !== 0) return
    // The second click of a double click would only open it twice.
    if (gesture.kind === 'link' && event.detail <= 1) links.open(gesture.target)
    if (gesture.kind !== 'report' || event.buttons === 0) letGo(event)
  }, { signal })

  surface.addEventListener('mousemove', (event) => {
    if (gesture === null && event.buttons === 0 && isForProgram(event) && session.modes.mouse === 'any') report(event, 'move', null)
  }, { signal })

  surface.addEventListener('contextmenu', (event) => {
    event.preventDefault()
    if (gesture === null && !isForProgram(event)) onMenu(event)
  }, { signal })

  surface.addEventListener('wheel', (event) => {
    event.preventDefault()
    // Chromium reports a trackpad pinch as Ctrl+wheel.
    if (event.ctrlKey) return
    const { metrics } = geometry()
    const lines = wheelSteps.add(event, metrics.cellHeight, metrics.rows)
    if (lines === 0) return
    onActivity('pointer')
    if (reader() !== null) {
      scroll(lines)
      return
    }
    const { modes } = session
    const count = Math.abs(lines)
    const wheelReport = event.shiftKey ? '' : encode(event, lines < 0 ? 'wheel-up' : 'wheel-down', null)
    if (wheelReport !== '') session.send(wheelReport.repeat(count))
    else if (modes.alternateScreen) session.send((encodeKey(arrowKey(lines < 0 ? 'ArrowUp' : 'ArrowDown'), modes) ?? '').repeat(count))
    else scroll(lines)
  }, { signal, passive: false })

  signal.addEventListener('abort', endGesture)

  return {
    get isReporting() {
      return gesture?.kind === 'report'
    },
  }
}
