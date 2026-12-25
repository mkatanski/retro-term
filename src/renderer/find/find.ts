import { cellToPoint, gridPosition, type ScreenGeometry } from '../input'
import type { TerminalModes, TerminalSession } from '../terminal'
import { createFindField, type FindElements } from './find-field'
import { createFindOverlay, type FindPicture } from './find-overlay'
import { Hunt, type Direction, type HuntedTerminal } from './hunt'

export type FindTerminal = HuntedTerminal & Pick<TerminalSession, 'clear'> & {
  readonly selection: Pick<TerminalSession['selection'], 'text'>
}

/** What the commands of the menu work on. */
export interface FindTarget extends Pick<TerminalSession, 'selectAll' | 'clear' | 'input'> {
  readonly selection: Pick<TerminalSession['selection'], 'text'>
  readonly modes: Pick<TerminalModes, 'bracketedPaste'>
}

export interface FindOptions {
  readonly elements: FindElements
  /** The layer over the glass that takes the mouse. */
  readonly surface: HTMLElement
  /** Seconds. */
  readonly now: () => number
  /** Of the terminal without the line. */
  readonly geometry: () => ScreenGeometry
  /** False while something else than the terminal is on the tube. */
  readonly mayOpen: () => boolean
  /** Holds back a held key, so that the screen does not flicker (NFR-08). */
  readonly mayStep: (t: number) => boolean
  /** The line has come, or it has gone. Whoever has the keyboard now must take the focus. */
  readonly onToggle: (isOpen: boolean) => void
  /** The key held down now has closed the line, and must not go on into the shell. */
  readonly dropKey: () => void
  readonly onTyped: () => void
  /** It looks different now, or there is work to do. */
  readonly onChange: () => void
}

/** Finding text in the terminal that is shown, with a line at the bottom of the tube. */
export interface Find {
  /** From now on this is the terminal shown. The line belongs to the one before and goes with it. */
  attach(session: FindTerminal): void
  readonly open: () => void
  /** As Escape does. */
  readonly close: () => void
  /** To the next match; without the line, of the last text that was looked for. */
  readonly step: (direction: Direction) => void
  /** Something else gets the tube and the keyboard. onToggle is not called. */
  dismiss(): void
  readonly isOpen: boolean
  readonly focus: () => void
  /** What the commands of the menu work on; null while the line is closed. */
  readonly target: FindTarget | null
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

export function createFind(options: FindOptions): Find {
  const { elements, surface, now, geometry, mayOpen, mayStep, onToggle, dropKey, onTyped, onChange } = options
  const overlay = createFindOverlay()
  let session: FindTerminal | null = null
  /** The search of the open line. */
  let hunt: Hunt | null = null
  /** A single step without the line. */
  let errand: Hunt | null = null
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
      if (composed === null && hunt !== null) look(hunt, text, true)
      onChange()
    },
    onStep: (direction) => { step(direction) },
    onClose: () => {
      dropKey()
      close()
    },
  })

  const look = (where: Hunt, text: string, isFollowing: boolean): void => {
    if (text !== '') needle = text
    count = ''
    isAwaited = true
    where.look(text, isFollowing)
  }

  const dismiss = (): void => {
    errand?.end()
    errand = null
    if (hunt === null) return
    hunt.end()
    hunt = null
    field.close()
  }

  const close = (): void => {
    if (hunt === null) return
    dismiss()
    onToggle(false)
    onChange()
  }

  const open = (): void => {
    if (hunt !== null) {
      field.focus()
      field.selectAll()
    } else if (session !== null && mayOpen()) {
      dismiss()
      hunt = new Hunt(session, COVERED)
      look(hunt, needle, false)
      onToggle(true)
      field.open(needle)
    }
    onChange()
  }

  const step = (direction: Direction): void => {
    if (session === null || !mayOpen() || !mayStep(now())) return
    isAwaited = true
    if (hunt !== null) hunt.go(direction)
    else if (needle === '') open()
    else if (errand === null) {
      errand = new Hunt(session, 0)
      errand.look(needle, true)
      errand.goFromSelection(direction)
    } else errand.go(direction)
    onChange()
  }

  /** The count in words. Returns when there is more to tell. */
  const tell = (t: number, tally: Hunt['tally']): number => {
    if (tally === null) {
      if (count === '') field.say('')
      return Infinity
    }
    const { number, count: all } = tally
    count = all === 0 ? 'NO MATCHES' : `${number}/${all}`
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
    if (hunt === null || event.ctrlKey || event.deltaY === 0) return
    if (!hunt.view.wheel(event.deltaY)) {
      hunt.letGo()
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    onChange()
  }, { capture: true, passive: false })
  surface.addEventListener('mousedown', (event) => {
    if (hunt === null) return
    // Copying is about what was selected last.
    field.selectNothing()
    field.focus()
    const shown = geometry()
    if (gridPosition({ x: event.clientX, y: event.clientY }, shown).row < shown.metrics.rows - COVERED) {
      hunt.letGo()
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
  }, { capture: true })

  const target: FindTarget = {
    selectAll: field.selectAll,
    clear: () => { session?.clear() },
    // The clipboard may have taken longer than the line was open.
    input: (text) => { if (hunt !== null) field.insert(text) },
    selection: { text: () => (field.selected === '' ? (session?.selection.text() ?? '') : field.selected) },
    modes: { bracketedPaste: false },
  }

  const place = (shown: ScreenGeometry): ScreenGeometry => {
    const lift = hunt?.view.lift ?? 0
    if (lift === 0) return shown
    const { metrics } = shown
    return { ...shown, metrics: { ...metrics, originY: metrics.originY - lift * metrics.cellHeight } }
  }

  return {
    attach(next) {
      if (next === session) return
      if (hunt === null) dismiss()
      else close()
      session = next
    },
    open,
    close,
    step,
    dismiss,
    get isOpen() {
      return hunt !== null
    },
    focus: field.focus,
    get target() {
      return hunt === null ? null : target
    },
    advance() {
      hunt?.advance(now)
      errand?.advance(now)
      if (errand?.isComplete !== true) return
      errand.end()
      errand = null
    },
    apply(picture, t) {
      if (hunt === null) {
        overlay.leave(picture.grid)
        return errand === null ? picture : { ...picture, next: t }
      }
      const next = hunt.isComplete ? tell(t, hunt.tally) : t
      const drawn = overlay.draw(picture, { hunt, field: field.state, isFocused: field.isFocused, count }, t)
      field.moveTo(cellToPoint(drawn.cursor, geometry()))
      return { ...drawn, next: Math.min(picture.next, next) }
    },
    place,
    uncovered(shown) {
      if (hunt === null) return shown
      const placed = place(shown)
      return { ...placed, metrics: { ...placed.metrics, rows: placed.metrics.rows + hunt.view.lift - COVERED } }
    },
  }
}

