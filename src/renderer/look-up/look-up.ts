import type { NamedFiles, PopUpContext } from '@shared/ipc'
import type { ScreenGeometry } from '../input'
import type { CellPosition, TerminalSession } from '../terminal'
import { namesUnder, wordUnder, type PlacedWord } from './look-at'
import { createUnseenWord } from './unseen-word'

/** What tells a channel's files from those of another machine. */
export interface FilesOf {
  readonly id: string | null
  /** Where its shell is, if that is on this machine. */
  readonly folder: string | null
  readonly session: Pick<TerminalSession, 'folder'>
}

export interface LookUpOptions {
  readonly window: Window
  /** Transparent layer over the glass. */
  readonly surface: HTMLElement
  readonly geometry: () => ScreenGeometry
  /** The channel shown. */
  readonly files: () => FilesOf
}

type Shown = Pick<TerminalSession, 'engine' | 'palette' | 'grid' | 'isUpdating'>

/** Words for the dictionary of macOS and files for Quick Look (APP-16). Only the user's hand ever asks for one. */
export interface LookUp {
  /**
   * Once per frame, with the terminal on the screen or null, and the cell under the pointer. macOS tells nobody of a
   * force click or a tap with three fingers: Chromium answers both itself, with the text that it finds in the page.
   */
  look(session: Shown | null, cell: CellPosition | null): void
  /** What the menu is to know of a cell. Call it while the browser handles the event: it hears of no other selection. */
  ask(session: Shown, cell: CellPosition | null): Pick<PopUpContext, 'word' | 'files'>
  /** The menu is gone, and so is whatever wanted the word. */
  readonly menuClosed: () => void
  /** Whoever types has the selection back. */
  readonly release: () => void
}

/** What was selected in the field with the keyboard before a word of the glass was. */
interface Field {
  readonly input: HTMLInputElement | HTMLTextAreaElement
  readonly range: Parameters<HTMLInputElement['setSelectionRange']>
}

function fieldWithKeyboard({ activeElement }: Document): Field | null {
  if (!(activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement)) return null
  const { selectionStart, selectionEnd, selectionDirection } = activeElement
  return { input: activeElement, range: [selectionStart, selectionEnd, selectionDirection ?? 'none'] }
}

export function createLookUp({ window, surface, geometry, files }: LookUpOptions): LookUp {
  const { document } = window
  // Within a shadow every event is still one of the glass itself.
  const pointed = createUnseenWord(surface.attachShadow({ mode: 'open' }), { isUnderPointer: true })
  // The browser hears of no selection in there, so the word for the menu lies in the page.
  const named = createUnseenWord(document.body)
  let seen: readonly unknown[] = []
  /** Set while the word for the menu is selected. */
  let held: { readonly field: Field | null; isMenuClosed: boolean } | null = null

  const release = (): void => {
    if (held === null) return
    const { field } = held
    held = null
    if (named.isSelected) {
      if (field?.input === document.activeElement) field.input.setSelectionRange(...field.range)
      else document.getSelection()?.removeAllRanges()
    }
    named.place(null)
  }

  const hold = (word: PlacedWord): void => {
    held = { field: fieldWithKeyboard(document), isMenuClosed: false }
    named.place({ word, geometry: geometry() })
    named.select()
  }

  for (const type of ['keydown', 'mousedown'] as const) window.addEventListener(type, release, { capture: true, passive: true })
  // Not at once when the menu closes: only while it handles an event does the browser hear what is selected.
  for (const type of ['mousemove', 'wheel'] as const) {
    window.addEventListener(type, () => { if (held?.isMenuClosed === true) release() }, { capture: true, passive: true })
  }

  /** Files of another machine have the same names, and are others. */
  const filesNamed = (names: readonly string[]): NamedFiles | null => {
    const { id, folder, session } = files()
    return id === null || (folder === null && session.folder !== null) ? null : { session: id, folder, names }
  }

  return {
    look(session, cell) {
      if (session === null || cell === null) {
        seen = []
        pointed.place(null)
        return
      }
      // The terminal is ahead of its picture.
      if (session.isUpdating && seen[0] === session) return
      const shown = geometry()
      const facts = [session, session.grid, session.grid.revision, cell.col, cell.row, shown.layout, shown.metrics.originY, shown.metrics.cellHeight, shown.curvature]
      if (facts.length === seen.length && facts.every((fact, index) => fact === seen[index])) return
      seen = facts
      const word = wordUnder(session, cell)
      pointed.place(word === null ? null : { word, geometry: shown })
    },
    ask(session, cell) {
      release()
      if (cell === null) return {}
      const word = wordUnder(session, cell)
      if (word !== null) hold(word)
      const readable = filesNamed(namesUnder(session, cell))
      return { ...(word === null ? {} : { word: word.text }), ...(readable === null ? {} : { files: readable }) }
    },
    menuClosed() {
      if (held !== null) held.isMenuClosed = true
    },
    release,
  }
}
