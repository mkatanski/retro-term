import { createCopyMode, Stand, type CopyElements, type ReadTerminal } from '../copy'
import { cellToPoint, gridPosition, type PointerReader, type ScreenGeometry } from '../input'
import type { TerminalModes, TerminalSession } from '../terminal'
import { createFindField, type FindElements } from './find-field'
import { createFindOverlay, type FindPicture, type FindScene } from './find-overlay'
import { Hunt, type Direction } from './hunt'

export type FindTerminal = ReadTerminal & Pick<TerminalSession, 'clear' | 'input' | 'modes'> & {
  readonly selection: Pick<TerminalSession['selection'], 'take'>
}

/** What the commands of the menu work on. */
export interface FindTarget extends Pick<TerminalSession, 'selectAll' | 'clear' | 'input'> {
  /** All that a command has printed: the one that copy mode stands in, else the last one (INPUT-19). */
  selectOutput(): void
  readonly selection: Pick<TerminalSession['selection'], 'take'>
  readonly modes: Pick<TerminalModes, 'bracketedPaste'>
}

export interface LineElements extends FindElements {
  readonly copy: CopyElements
}

export interface FindOptions {
  readonly elements: LineElements
  /** The layer over the glass that takes the mouse. */
  readonly surface: HTMLElement
  /** Seconds. */
  readonly now: () => number
  /** Of the terminal without the line. */
  readonly geometry: () => ScreenGeometry
  /** False while something else than the terminal is on the tube. */
  readonly mayOpen: () => boolean
  /** Holds back a held key, so that the screen does not flicker (NFR-08). `isLate`: what it asked for before is still to be done. */
  readonly mayStep: (t: number, isLate?: boolean) => boolean
  /** The line has come, or it has gone. Whoever has the keyboard now must take the focus. */
  readonly onToggle: (isOpen: boolean) => void
  /** The key held down now has done its work, and must not go on in whatever has the keyboard next. */
  readonly dropKey: () => void
  readonly onTyped: () => void
  /** To the clipboard, and tells the user. */
  readonly onCopy: (text: string) => void
  /** It looks different now, or there is work to do. */
  readonly onChange: () => void
}

/** Finding text in the terminal that is shown, and copying from it, with a line at the bottom of the tube. */
export interface Find {
  /** From now on this is the terminal shown. The line belongs to the one before and goes with it. */
  attach(session: FindTerminal): void
  /** The field, with the last search. */
  readonly open: () => void
  /** As Escape does. */
  readonly close: () => void
  /** To the next match; without the field, in copy mode, of the last text that was looked for. */
  readonly step: (direction: Direction) => void
  /** Copy mode begins, or ends (SEL-01). */
  readonly toggleCopyMode: () => void
  /** To the prompt before or after the cursor of copy mode. False while that is off. */
  readonly jumpToPrompt: (direction: Direction) => boolean
  /** Something else gets the tube and the keyboard. onToggle is not called. */
  dismiss(): void
  /** The field or copy mode has the keyboard. */
  readonly isOpen: boolean
  readonly mode: 'field' | 'copy' | null
  readonly focus: () => void
  /** What the commands of the menu work on; null while the line is closed. */
  readonly target: FindTarget | null
  /** What the mouse does; null when it is for the terminal. */
  readonly pointer: PointerReader | null
  /** Goes on with the search. Call before the terminal is drawn. */
  advance(): void
  apply<Picture extends FindPicture>(picture: Picture, t: number): Picture
  /** Where the terminal is while the line has lifted it. */
  place(geometry: ScreenGeometry): ScreenGeometry
  /** The same, without the row that the line covers. */
  uncovered(geometry: ScreenGeometry): ScreenGeometry
}

/** Rows that the line covers. */
const COVERED = 1
/** While output goes on, a screen reader is told of the count at most this often. */
const COUNT_INTERVAL = 0.25

/** The line is there: one look at one terminal, from the first key to Escape. */
interface Visit {
  readonly stand: Stand
  readonly hunt: Hunt
  readonly mode: 'field' | 'copy'
}

export function createFind(options: FindOptions): Find {
  const { elements, surface, now, geometry, mayOpen, mayStep, onToggle, dropKey, onTyped, onCopy, onChange } = options
  const overlay = createFindOverlay()
  let session: FindTerminal | null = null
  let visit: Visit | null = null
  /** The cursor of copy mode goes to the current match as soon as that is known. */
  let isArriving = false
  /** The last text that was looked for, in whatever channel. */
  let needle = ''
  /** On the tube. It stays while the search goes on after output. */
  let count = ''
  let toldAt = Number.NEGATIVE_INFINITY
  /** The user has done something, and wants to know what came of it. */
  let isAwaited = false

  const field = createFindField(elements, {
    onEdit: () => {
      const { text, composed } = field.state
      onTyped()
      if (composed === null && visit?.mode === 'field') look(visit.hunt, text, true)
      onChange()
    },
    onStep: (direction) => { step(direction) },
    onAccept: () => { accept() },
    onClose: () => { close() },
  })
  const copyMode = createCopyMode({
    elements: elements.copy, now, mayStep, onCopy, onChange,
    onMatch: (direction) => {
      // Without a search there is nowhere to go.
      if (visit === null || visit.hunt.needle === '') return
      if (mayStep(now())) goToMatch(visit.hunt, direction)
    },
    onFind: () => {
      dropKey()
      open()
    },
    onLeave: () => { close() },
  })

  const look = (hunt: Hunt, text: string, isFollowing: boolean): void => {
    if (text !== '') needle = text
    count = ''
    isAwaited = true
    hunt.look(text, isFollowing)
  }

  const enter = (): Visit | null => {
    if (visit !== null) return visit
    if (session === null || !mayOpen()) return null
    const stand = new Stand(session, COVERED)
    return { stand, hunt: new Hunt(stand), mode: 'field' }
  }

  /** With the cursor in view, unless it is about to go to a match. */
  const beginCopyMode = (from: Visit, isArrivingSoon = false): void => {
    const wasClosed = visit === null
    visit = { ...from, mode: 'copy' }
    field.close()
    const { cursor } = copyMode.begin(from.stand)
    if (!isArrivingSoon) from.stand.view.follow(cursor.line)
    if (wasClosed) onToggle(true)
    copyMode.focus()
  }

  /** The cursor is where the user is; without one, the search begins at the end of what is in view. */
  const goToMatch = (hunt: Hunt, direction: Direction, isFirst = false): void => {
    const { reader } = copyMode
    if (reader === null || visit === null) return
    if (isArriving) {
      // The cursor is not yet where the step before leads to.
      hunt.goOn(direction)
      arrive()
      return
    }
    const { view } = visit.stand
    const from = isFirst && reader.span === null ? { line: view.firstLine + view.rows - 1, col: Infinity } : reader.cursor
    if (isFirst) reader.drop()
    isAwaited = true
    hunt.goFrom(from, direction)
    arriveSoon()
  }

  /** Nothing waits for the search, but the keys that come next need to know where it ends. */
  const arriveSoon = (): void => {
    isArriving = true
    copyMode.hold()
    arrive()
  }

  const arrive = (): void => {
    if (!isArriving || visit?.hunt.isComplete !== true) return
    isArriving = false
    const { current } = visit.hunt
    if (current === null) {
      // The field says that there is none, and is the place to look for something else.
      open()
      return
    }
    visit.stand.view.reveal(current)
    copyMode.reader?.found(current)
    copyMode.resume()
  }

  const accept = (): void => {
    if (visit?.mode !== 'field' || visit.hunt.needle === '' || (visit.hunt.isComplete && visit.hunt.current === null)) return
    dropKey()
    visit.hunt.letGo()
    beginCopyMode(visit, true)
    copyMode.reader?.drop()
    arriveSoon()
    onChange()
  }

  const dismiss = (): void => {
    if (visit === null) return
    const { stand, hunt, mode } = visit
    visit = null
    isArriving = false
    if (mode === 'copy') {
      copyMode.end()
      stand.view.leave()
    } else stand.view.restore()
    hunt.dispose()
    stand.dispose()
    field.close()
  }

  const close = (): void => {
    if (visit === null) return
    // One Escape ends it all (FIND-07).
    visit.stand.session.selection.clear()
    // A key that is still held down, whoever closes it, must type nothing into the shell.
    dropKey()
    dismiss()
    onToggle(false)
    onChange()
  }

  const open = (): void => {
    if (visit?.mode === 'field') {
      field.focus()
      field.selectAll()
      onChange()
      return
    }
    const next = enter()
    if (next === null) return
    const wasClosed = visit === null
    if (!wasClosed) {
      isArriving = false
      copyMode.end()
      next.stand.view.save()
    }
    visit = { ...next, mode: 'field' }
    look(next.hunt, needle, false)
    if (wasClosed) onToggle(true)
    field.open(needle)
    onChange()
  }

  const step = (direction: Direction): void => {
    if (session === null || !mayOpen() || !mayStep(now())) return
    if (visit?.mode === 'field') {
      isAwaited = true
      visit.hunt.go(direction)
    } else if (needle === '') open()
    else {
      const isFirst = visit === null
      const next = enter()
      if (next === null) return
      if (visit === null) beginCopyMode(next, true)
      if (next.hunt.needle === '') look(next.hunt, needle, false)
      goToMatch(next.hunt, direction, isFirst)
    }
    onChange()
  }

  const toggleCopyMode = (): void => {
    if (visit?.mode === 'copy') close()
    else {
      const next = enter()
      if (next === null) return
      if (next.hunt.current !== null) accept()
      else {
        next.hunt.letGo()
        beginCopyMode(next)
      }
    }
    onChange()
  }

  /** The count in words. Returns when there is more to tell. */
  const tell = (t: number, tally: Hunt['tally'], isTold: boolean): number => {
    if (tally === null) {
      if (count === '') field.say('')
      return Infinity
    }
    const { number, count: all } = tally
    count = all === 0 ? 'NO MATCHES' : `${number}/${all}`
    if (!isTold) return Infinity
    const words = all === 0 ? 'No matches' : `${number} of ${all}`
    if (words === elements.count.textContent) return Infinity
    if (!isAwaited && t < toldAt + COUNT_INTERVAL) return toldAt + COUNT_INTERVAL
    field.say(words)
    toldAt = t
    isAwaited = false
    return Infinity
  }

  // Ahead of whoever scrolls the terminal and selects in it.
  surface.addEventListener('wheel', (event) => {
    if (visit?.mode !== 'field' || event.ctrlKey || event.deltaY === 0) return
    if (!visit.stand.view.wheel(event.deltaY)) {
      visit.hunt.letGo()
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    onChange()
  }, { capture: true, passive: false })
  surface.addEventListener('mousedown', (event) => {
    if (visit === null) return
    // Copying is about what was selected last.
    field.selectNothing()
    focus()
    const shown = geometry()
    if (gridPosition({ x: event.clientX, y: event.clientY }, shown).row < shown.metrics.rows - COVERED) {
      visit.hunt.letGo()
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
  }, { capture: true })

  function focus(): void {
    if (visit?.mode === 'copy') copyMode.focus()
    else field.focus()
  }

  const clear = (): void => { session?.clear() }
  /** The match that is lit most (FIND-05). */
  const currentText = (): string => {
    const current = visit?.hunt.current ?? null
    return visit === null || current === null ? '' : visit.stand.textOf(current)
  }
  const fieldTarget: FindTarget = {
    selectAll: field.selectAll,
    selectOutput: () => {
      const terminal = visit?.stand.session
      close()
      terminal?.selectOutput()
    },
    clear,
    // The clipboard may have taken longer than the line was open.
    input: (text) => { if (visit?.mode === 'field') field.insert(text) },
    selection: {
      take: () => field.selected || (session?.selection.take() ?? '') || currentText(),
    },
    modes: { bracketedPaste: false },
  }
  const copyTargetOf = (terminal: FindTerminal): FindTarget => ({
    selectAll: () => {
      copyMode.reader?.selectAll()
      onChange()
    },
    selectOutput: () => {
      copyMode.reader?.selectOutput()
      onChange()
    },
    // Nothing is left to be read, unless a full-screen program keeps its text.
    clear: () => {
      if (visit?.stand.session === terminal && !terminal.modes.alternateScreen) close()
      terminal.clear()
    },
    // Whoever pastes has finished reading.
    input: (text) => {
      if (visit?.stand.session === terminal) close()
      terminal.input(text)
    },
    selection: terminal.selection,
    modes: { get bracketedPaste() { return terminal.modes.bracketedPaste } },
  })

  const place = (shown: ScreenGeometry): ScreenGeometry => {
    const lift = visit?.stand.view.lift ?? 0
    if (lift === 0) return shown
    const { metrics } = shown
    return { ...shown, metrics: { ...metrics, originY: metrics.originY - lift * metrics.cellHeight } }
  }

  return {
    attach(next) {
      if (next === session) return
      if (visit !== null) {
        dropKey()
        dismiss()
        onToggle(false)
        onChange()
      }
      session = next
    },
    open,
    close,
    step,
    toggleCopyMode,
    jumpToPrompt(direction) {
      if (visit?.mode !== 'copy') return false
      copyMode.perform({ kind: 'prompt', direction })
      return true
    },
    dismiss,
    get isOpen() {
      return visit !== null
    },
    get mode() {
      return visit?.mode ?? null
    },
    focus,
    get target() {
      return visit === null || session === null ? null : visit.mode === 'field' ? fieldTarget : copyTargetOf(session)
    },
    get pointer() {
      return visit?.mode === 'copy' ? copyMode.pointer : null
    },
    advance() {
      if (visit === null) return
      const { stand, hunt, mode } = visit
      const { epoch } = stand
      stand.update()
      if (mode === 'copy' && stand.epoch !== epoch) {
        // The text that was read is gone (SEL-08).
        close()
        return
      }
      hunt.advance(now)
      copyMode.advance()
      arrive()
    },
    apply(picture, t) {
      if (visit === null) {
        overlay.leave(picture.grid)
        return picture
      }
      const { stand, hunt, mode } = visit
      const next = Math.min(hunt.isComplete ? tell(t, hunt.tally, mode === 'field') : t, copyMode.tell(t))
      const { cursor } = copyMode
      const line: FindScene['line'] = mode === 'copy' && cursor !== null
        ? { kind: 'copy', cursor, isFocused: copyMode.isFocused }
        : { kind: 'field', field: field.state, isFocused: field.isFocused }
      const drawn = overlay.draw(picture, { stand, hunt, line, count }, t)
      if (mode === 'field') field.moveTo(cellToPoint(drawn.cursor, geometry()))
      return { ...drawn, next: Math.min(picture.next, next) }
    },
    place,
    uncovered(shown) {
      if (visit === null) return shown
      const placed = place(shown)
      return { ...placed, metrics: { ...placed.metrics, rows: placed.metrics.rows + visit.stand.view.lift - COVERED } }
    },
  }
}
