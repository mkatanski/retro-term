import type { Settings } from '@shared/settings'
import { createFindField, type FindElements, type FindTarget } from '../find'
import { cellToPoint, type ScreenGeometry } from '../input'
import { createCatalogue, type Deed, type ListedChannel, type PaletteEntry } from './entries'
import { paletteLayout, type PaletteLayout } from './layout'
import { moveMark, scrollView, viewOf, type ListView } from './list-view'
import { createListbox } from './listbox'
import { rank } from './match'
import { createPaletteOverlay, type PalettePicture } from './palette-overlay'
import { watchPalettePointer } from './pointer'
import { createRecent } from './recent'

/** The parts of index.html that the palette is made of. Nothing of it is seen: the tube draws it. */
export interface PaletteElements extends FindElements {
  readonly list: HTMLElement
}

export interface PaletteOptions {
  readonly elements: PaletteElements
  /** The layer over the glass that takes the mouse. */
  readonly surface: HTMLElement
  /** Seconds. */
  readonly now: () => number
  readonly geometry: () => ScreenGeometry
  /** What the user has set, as the settings screen shows it. */
  readonly settings: () => Settings
  /** The open channels, by number. */
  readonly channels: () => readonly ListedChannel[]
  /** False while something else than the terminal is on the tube. */
  readonly mayOpen: () => boolean
  /** The key that moves the mark is held down. */
  readonly isHeld: () => boolean
  /** Holds back a held key, so that the list does not flicker (NFR-08). */
  readonly mayTurn: (t: number) => boolean
  /** Tells of anything whether it means nothing now. Asked for once for each picture. */
  readonly idleNow: () => (deed: Deed) => boolean
  /** Does what was chosen. The palette is closed by then, and the terminal has the keyboard. */
  readonly perform: (deed: Deed) => void
  /** Of the channel shown. */
  readonly terminal: () => Pick<FindTarget, 'clear' | 'selection' | 'selectOutput'>
  /** The palette has come, or it has gone. Whoever has the keyboard now must take the focus. */
  readonly onToggle: (isOpen: boolean) => void
  /** The key held down now has done its work, and must not go on in whatever has the keyboard next. */
  readonly dropKey: () => void
  readonly onTyped: () => void
  /** It looks different now. */
  readonly onChange: () => void
}

/** The list of everything that can be done, over the terminal (PAL-01). */
export interface Palette {
  /** Comes, or goes. */
  readonly toggle: () => void
  /** Another channel is shown: the palette was opened over the one before, and goes with it. */
  attach(): void
  /** Something else gets the tube and the keyboard. onToggle is not called. */
  dismiss(): void
  readonly isOpen: boolean
  readonly focus: () => void
  /** What the commands of the menu work on; null while the palette is closed. */
  readonly target: FindTarget | null
  apply<Picture extends PalettePicture>(picture: Picture, t: number): Picture
  /** Where the terminal can be pointed at: nowhere while the palette is open. */
  uncovered(geometry: ScreenGeometry): ScreenGeometry
}

/** So many of the things that were used last stand first. */
const MOST_RECENT = 8
const START: ListView = { first: 0, marked: 0 }

export function createPalette(options: PaletteOptions): Palette {
  const { elements, surface, now, geometry, settings, channels, mayOpen, isHeld, mayTurn, idleNow, perform, terminal, onToggle, dropKey, onTyped, onChange } = options
  const catalogue = createCatalogue()
  const recent = createRecent(MOST_RECENT)
  const overlay = createPaletteOverlay()
  let isOpen = false
  /** What is looked for; not what an input method is still composing. */
  let text = ''
  let view = START
  /** The marked entry by its name: the list may change under it. */
  let markedId: string | null = null
  let found: { readonly all: readonly PaletteEntry[]; readonly text: string; readonly entries: readonly PaletteEntry[] } | null = null

  const idleEntries = (): ((entry: PaletteEntry) => boolean) => {
    const isIdle = idleNow()
    return ({ does }) => isIdle(does)
  }
  const layout = (): PaletteLayout => paletteLayout(geometry().metrics)

  /** What fits the text, or everything with what was used last in front. The mark is where it was, as far as that is still there. */
  const look = (): readonly PaletteEntry[] => {
    const all = catalogue(settings(), channels())
    if (found?.all !== all || found.text !== text) {
      found = { all, text, entries: rank(all, text) ?? recent.first(all) }
      const at = found.entries.findIndex(({ id }) => id === markedId)
      if (at >= 0) view = { ...view, marked: at }
    }
    const { entries } = found
    show(entries, view)
    return entries
  }
  const show = (entries: readonly PaletteEntry[], next: ListView): void => {
    view = viewOf(next, entries.length, layout().room)
    markedId = entries[view.marked]?.id ?? null
  }

  /** With nothing typed the mark begins where Return does something; otherwise at what fits best, whatever that is. */
  const begin = (): void => {
    markedId = null
    view = START
    const entries = look()
    if (text !== '') return
    const isIdle = idleEntries()
    show(entries, { first: 0, marked: Math.max(0, entries.findIndex((entry) => !isIdle(entry))) })
  }

  const move = (by: number): void => {
    const entries = look()
    const next = moveMark(view, by, entries.length, layout().room, isHeld())
    // The mark waits at the edge: what Return would do is always in view.
    if (next.first !== view.first && !mayTurn(now())) return
    show(entries, next)
    onChange()
  }

  const choose = (entry: PaletteEntry | undefined): void => {
    if (entry === undefined || idleEntries()(entry)) return
    recent.note(entry.id)
    close()
    perform(entry.does)
  }

  const field = createFindField(elements, {
    onEdit: () => {
      onTyped()
      const { text: typed, composed } = field.state
      if (isOpen && composed === null && typed !== text) {
        text = typed
        begin()
        tell()
      }
      onChange()
    },
    onStep: move,
    onAccept: () => { choose(look()[view.marked]) },
    onClose: () => { close() },
  })
  elements.input.addEventListener('keydown', (event) => {
    const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    if (event.isComposing || !isPlain || (event.key !== 'PageUp' && event.key !== 'PageDown')) return
    event.preventDefault()
    move((event.key === 'PageUp' ? -1 : 1) * Math.max(1, layout().room))
  })
  const listbox = createListbox(elements.list, elements.input, (id) => { choose(look().find((entry) => entry.id === id)) })

  const tell = (): void => {
    const { length } = look()
    field.say(text === '' ? '' : length === 0 ? 'No matches' : length === 1 ? '1 match' : `${length} matches`)
  }

  watchPalettePointer({
    surface, geometry, layout,
    isOpen: () => isOpen,
    onPress: field.focus,
    onPoint: (row) => {
      const entries = look()
      if (view.first + row >= entries.length) return
      show(entries, { ...view, marked: view.first + row })
      onChange()
    },
    onClick: (row) => { choose(look()[view.first + row]) },
    onClickBeside: () => { close() },
    onWheel: (rows) => {
      const entries = look()
      show(entries, scrollView(view, rows, entries.length, layout().room))
      onChange()
    },
  })

  const dismiss = (): void => {
    if (!isOpen) return
    isOpen = false
    text = ''
    found = null
    field.close()
    listbox.clear()
  }

  function close(): void {
    if (!isOpen) return
    dropKey()
    dismiss()
    onToggle(false)
    onChange()
  }

  const open = (): void => {
    if (!mayOpen()) return
    dropKey()
    isOpen = true
    onToggle(true)
    field.open('')
    begin()
    onChange()
  }

  const target: FindTarget = {
    selectAll: field.selectAll,
    selectOutput: () => {
      close()
      terminal().selectOutput()
    },
    clear: () => { terminal().clear() },
    // The clipboard may have taken longer than the palette was open.
    input: (pasted) => { if (isOpen) field.insert(pasted) },
    selection: { take: () => field.selected || terminal().selection.take() },
    modes: { bracketedPaste: false },
  }

  return {
    toggle() {
      if (isOpen) close()
      else open()
    },
    attach() {
      if (!isOpen) return
      dropKey()
      dismiss()
      onToggle(false)
      onChange()
    },
    dismiss,
    get isOpen() {
      return isOpen
    },
    focus: field.focus,
    get target() {
      return isOpen ? target : null
    },
    apply(picture, t) {
      if (!isOpen) {
        overlay.leave(picture.grid)
        return picture
      }
      const entries = look()
      const isIdle = idleEntries()
      const drawn = overlay.draw(picture, { ...view, entries, field: field.state, isFocused: field.isFocused, isIdle }, t)
      const shown = geometry()
      listbox.show({ ...view, entries, isIdle, layout: paletteLayout(picture.grid), geometry: shown })
      field.moveTo(cellToPoint(drawn.cursor, shown))
      return drawn
    },
    uncovered: (shown) => (isOpen ? { ...shown, metrics: { ...shown.metrics, cols: 0, rows: 0 } } : shown),
  }
}
