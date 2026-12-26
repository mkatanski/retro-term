import type { PointerReader } from '../input'
import { copyActionOf, type CopyAction } from './copy-keys'
import { lastLine } from './motions'
import { Reader } from './reader'
import type { Stand } from './stand'

/** The parts of index.html that belong to copy mode. Nothing of them is seen: the tube draws it. */
export interface CopyElements {
  /** Has the keyboard while the mode is on. */
  readonly keys: HTMLElement
  /** Says to a screen reader what happens (SEL-09). */
  readonly status: HTMLElement
}

export interface CopyModeOptions {
  readonly elements: CopyElements
  /** Seconds. */
  readonly now: () => number
  /** Holds back a held key, so that the screen does not flicker (NFR-08). `isLate`: what it asked for before is still to be done. */
  readonly mayStep: (t: number, isLate?: boolean) => boolean
  /** To the next match from the cursor. */
  readonly onMatch: (direction: 1 | -1) => void
  readonly onFind: () => void
  readonly onLeave: () => void
  readonly onCopy: (text: string) => void
  readonly onChange: () => void
}

/** Where the cursor is drawn. */
export interface CopyCursor {
  /** A numbered line. */
  readonly line: number
  readonly col: number
  /** The view is on its way there, so that the cursor waits at the edge. */
  readonly isAhead: boolean
}

/** Reading, selecting and copying the text with the keys (SEL-01 to SEL-05). */
export interface CopyMode {
  /** Null while it is off. */
  readonly reader: Reader | null
  readonly cursor: CopyCursor | null
  readonly isFocused: boolean
  readonly pointer: PointerReader
  /** The view stays on its text from now on. Whoever begins it brings the cursor into view. */
  begin(stand: Stand): Reader
  /** Nothing is selected any more. */
  end(): void
  readonly focus: () => void
  readonly perform: (action: CopyAction) => void
  /** Keys wait until resume(), because nobody knows yet where the cursor will be. */
  hold(): void
  resume(): void
  /** Brings the cursor into view, or as soon as it may. */
  follow(): void
  /** Call after output, when the stand is up to date, before the terminal is drawn. */
  advance(): void
  /** Tells a screen reader what is new. Returns when there is more to tell, or to do. */
  tell(t: number): number
}

/** A selection is read out once it has been the same for so long. */
const SETTLED = 0.25
/** Characters of a selection that are read out (SEL-09). */
const MOST_READ_OUT = 1000

export function createCopyMode(options: CopyModeOptions): CopyMode {
  const { elements: { keys, status }, now, mayStep, onMatch, onFind, onLeave, onCopy, onChange } = options
  let on: { readonly stand: Stand; readonly reader: Reader } | null = null
  let isFocused = false
  /** Keys pressed while the next match is still being looked for. */
  let waiting: CopyAction[] | null = null
  /** Rows that the view has to go as well as the cursor. */
  let shift = 0
  /** The view has not followed the cursor yet. */
  let isLate = false
  /** Since when the selection is what it is, while nobody was told. */
  let changedAt: number | null = null

  const say = (text: string): void => {
    if (status.textContent !== text) status.textContent = text
  }

  const bring = (): void => {
    if (on === null) return
    const { stand: { view }, reader } = on
    if (shift !== 0) view.scroll(shift)
    view.follow(reader.cursor.line)
    shift = 0
    isLate = false
  }

  const follow = (): void => {
    if (on === null) return
    const { line } = on.reader.cursor
    if (shift === 0 && on.stand.view.shows({ startLine: line, endLine: line })) isLate = false
    else if (mayStep(now())) bring()
    else isLate = true
  }

  const goToPrompt = (direction: 1 | -1): void => {
    if (on === null || !mayStep(now())) return
    const { stand: { session, numbers, view }, reader } = on
    const beyond = session.promptLines.map((line) => line + numbers.dropped).filter((line) => (line - reader.cursor.line) * direction > 0)
    if (beyond.length === 0 && direction === -1) return
    const line = beyond.length === 0 ? lastLine(session.engine.buffer.active) + numbers.dropped : direction === 1 ? Math.min(...beyond) : Math.max(...beyond)
    reader.goTo(line)
    // As without the mode, it comes to the top (SHELL-09).
    view.scroll(line - view.firstLine)
    bring()
  }

  const copy = (text: string): void => {
    if (text === '') return
    onCopy(text)
    onLeave()
  }

  const carryOut = (action: CopyAction): void => {
    if (on === null) return
    const { reader, stand } = on
    switch (action.kind) {
      case 'move':
        reader.move(action.motion, action.isSelecting)
        follow()
        break
      case 'page': {
        const lines = Math.trunc(action.pages * stand.view.rows)
        reader.page(lines)
        shift += lines
        follow()
        break
      }
      case 'prompt':
        goToPrompt(action.direction)
        break
      case 'match':
        onMatch(action.direction)
        break
      case 'select':
        reader.toggle(action.unit)
        break
      case 'swap':
        reader.swap()
        follow()
        break
      case 'copy':
        copy(reader.text)
        break
      case 'copy-line':
        copy(reader.lineText)
        break
      case 'find':
        onFind()
        break
      case 'leave':
        onLeave()
    }
  }

  const perform = (action: CopyAction): void => {
    if (waiting !== null && action.kind !== 'leave' && action.kind !== 'find') waiting.push(action)
    else carryOut(action)
    changedAt = now()
    onChange()
  }

  keys.addEventListener('focus', () => { isFocused = true })
  keys.addEventListener('blur', () => { isFocused = false })
  keys.addEventListener('keydown', (event) => {
    const action = copyActionOf(event)
    if (action !== null) {
      event.preventDefault()
      // Held down, these two would make the selection flash (NFR-08).
      if (!event.repeat || (action.kind !== 'select' && action.kind !== 'swap')) perform(action)
    } else if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey) {
      // The keyboard stays here until the mode ends.
      event.preventDefault()
    }
    // Any other the menu may know. If it does not, it means nothing, and there is no shell to hear of it.
  })

  return {
    get reader() {
      return on?.reader ?? null
    },
    get cursor() {
      return on === null ? null : { ...on.reader.cursor, isAhead: isLate }
    },
    get isFocused() {
      return isFocused
    },
    pointer: {
      press(cell, unit) {
        on?.reader.press(cell, unit)
        changedAt = now()
        follow()
      },
      extend(cell) {
        on?.reader.extend(cell)
        changedAt = now()
        follow()
      },
      scroll(lines) {
        if (on === null) return
        on.stand.view.scroll(lines)
        on.reader.stayInView()
        shift = 0
        isLate = false
      },
    },
    begin(stand) {
      const reader = new Reader(stand)
      on = { stand, reader }
      waiting = null
      shift = 0
      stand.view.hold()
      keys.hidden = false
      say('Copy mode')
      changedAt = reader.span === null ? null : now()
      return reader
    },
    end() {
      if (on === null) return
      on.stand.session.selection.clear()
      on = null
      waiting = null
      isLate = false
      changedAt = null
      keys.hidden = true
      say('Copy mode ended')
    },
    focus() { keys.focus({ preventScroll: true }) },
    perform,
    hold() {
      waiting ??= []
    },
    resume() {
      const actions = waiting ?? []
      waiting = null
      changedAt = now()
      actions.forEach(perform)
    },
    follow,
    advance() {
      if (on === null) return
      on.reader.update()
      if (isLate && mayStep(now(), true)) bring()
    },
    tell(t) {
      if (on === null) return Infinity
      if (changedAt !== null && t >= changedAt + SETTLED) {
        changedAt = null
        const text = on.reader.excerpt(MOST_READ_OUT)
        if (text !== '') say(text)
      }
      return isLate ? t : changedAt === null ? Infinity : changedAt + SETTLED
    },
  }
}
