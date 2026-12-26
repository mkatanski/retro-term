import { gridPosition, type ScreenGeometry } from '../input'
import type { CellPosition, TerminalSession } from '../terminal'
import { findLink, type Link } from './find-link'

export interface LinkPointerOptions {
  readonly window: Window
  /** Transparent layer over the glass. */
  readonly surface: HTMLElement
  readonly geometry: () => ScreenGeometry
  /** look() may have another answer, though nobody has touched anything. */
  readonly onChange: () => void
}

type Place = Pick<MouseEvent, 'clientX' | 'clientY'>

export interface LinkPointer {
  /** The link under the pointer while Cmd is held. Once per frame, with the terminal on the screen or null when there is none. */
  look(session: TerminalSession | null): Link | null
  /** Where the pointer is, in cells. */
  readonly cell: CellPosition | null
  /** Null beside the text. */
  readonly cellAt: (place: Place) => CellPosition | null
  /** The target of the link that a press with Cmd is meant for. */
  pressed(event: MouseEvent): string | null
  /** The target of the link at a place, whatever is held. */
  at(place: Place): string | null
}

/** Follows the pointer and the Cmd key (LINK-02). Make it before anybody who swallows events on the window. */
export function createLinkPointer({ window, surface, geometry, onChange }: LinkPointerOptions): LinkPointer {
  const { document } = window
  let session: TerminalSession | null = null
  let place: Place | null = null
  let isCmdHeld = false
  let link: Link | null = null

  const cellAt = ({ clientX, clientY }: Place): CellPosition | null => {
    const shown = geometry()
    const position = gridPosition({ x: clientX, y: clientY }, shown)
    const cell = { col: Math.floor(position.col), row: Math.floor(position.row) }
    return cell.col >= 0 && cell.row >= 0 && cell.col < shown.metrics.cols && cell.row < shown.metrics.rows ? cell : null
  }
  const linkAt = (at: Place): Link | null => {
    const cell = cellAt(at)
    return session === null || cell === null ? null : findLink(session, cell)
  }

  const follow = (event: MouseEvent): void => {
    isCmdHeld = event.metaKey
    place = event.target === surface ? event : null
  }
  window.addEventListener('mousemove', follow, { capture: true, passive: true })
  window.addEventListener('mousedown', follow, { capture: true, passive: true })
  const onKey = ({ metaKey }: KeyboardEvent): void => { isCmdHeld = metaKey }
  window.addEventListener('keydown', onKey, { capture: true, passive: true })
  window.addEventListener('keyup', onKey, { capture: true, passive: true })
  window.addEventListener('blur', () => {
    isCmdHeld = false
    onChange()
  })
  document.documentElement.addEventListener('mouseleave', () => {
    place = null
    onChange()
  })

  return {
    look(shown) {
      const isSame = shown === session
      session = shown
      // Whatever covers the terminal may take the release of the key for itself.
      if (shown === null) isCmdHeld = false
      if (shown === null || place === null || !isCmdHeld || !document.hasFocus()) link = null
      // In the middle of an update the terminal is ahead of its picture.
      else if (!isSame || !shown.isUpdating) link = linkAt(place)
      return link
    },
    get cell() {
      return place === null ? null : cellAt(place)
    },
    cellAt,
    pressed(event) {
      if (!event.metaKey) return null
      const cell = cellAt(event)
      const isShown = cell !== null && link?.parts.some(({ row, from, to }) => row === cell.row && cell.col >= from && cell.col < to) === true
      return (isShown ? link : linkAt(event))?.target ?? null
    },
    at: (at) => linkAt(at)?.target ?? null,
  }
}
