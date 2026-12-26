import { gridPosition, type ScreenGeometry } from '../input'
import { WheelSteps } from '../input/wheel-steps'
import type { PaletteLayout } from './layout'

/** Where the mouse is: over the row of the list with this index, elsewhere on the palette, or beside it. */
type Place = number | 'palette' | 'beside'

export interface PalettePointerOptions {
  readonly surface: HTMLElement
  readonly isOpen: () => boolean
  readonly geometry: () => ScreenGeometry
  readonly layout: () => PaletteLayout
  /** Something was pressed: the field must have the keyboard. */
  readonly onPress: () => void
  /** The mouse is over this row now. */
  readonly onPoint: (row: number) => void
  readonly onClick: (row: number) => void
  readonly onClickBeside: () => void
  /** Rows; negative is up. */
  readonly onWheel: (rows: number) => void
}

/** The mouse over the palette. Make it before anybody who gives the terminal its mouse: nothing gets there while the palette is open. */
export function watchPalettePointer({ surface, isOpen, geometry, layout, onPress, onPoint, onClick, onClickBeside, onWheel }: PalettePointerOptions): void {
  const wheel = new WheelSteps()
  let pressed: Place | null = null
  let last = { x: Number.NaN, y: Number.NaN }

  const swallow = (event: Event): void => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const placeOf = ({ clientX, clientY }: MouseEvent): Place => {
    const position = gridPosition({ x: clientX, y: clientY }, geometry())
    const { col, row, cols, rows, listRow, room } = layout()
    const [x, y] = [Math.floor(position.col) - col, Math.floor(position.row) - row]
    if (x < 0 || y < 0 || x >= cols || y >= rows) return 'beside'
    const index = y + row - listRow
    return index >= 0 && index < room ? index : 'palette'
  }
  const point = (event: MouseEvent): void => {
    const place = placeOf(event)
    if (typeof place === 'number') onPoint(place)
  }

  surface.addEventListener('mousedown', (event) => {
    if (!isOpen()) return
    swallow(event)
    onPress()
    // With Ctrl it is the right button of macOS.
    if (event.button !== 0 || event.ctrlKey) return
    pressed = placeOf(event)
    point(event)
  }, { capture: true })
  // A press may end anywhere.
  surface.ownerDocument.defaultView?.addEventListener('mouseup', (event) => {
    const from = pressed
    pressed = null
    if (from === null || event.button !== 0 || !isOpen()) return
    swallow(event)
    if (event.target !== surface || placeOf(event) !== from) return
    if (from === 'beside') onClickBeside()
    else if (from !== 'palette') onClick(from)
  }, { capture: true })
  surface.addEventListener('mousemove', (event) => {
    // A drag that began in the terminal is the terminal's to the end.
    if (!isOpen() || (event.buttons !== 0 && pressed === null)) return
    swallow(event)
    // Browsers report a move whenever something changes under a mouse that rests.
    const { clientX: x, clientY: y } = event
    if (x === last.x && y === last.y) return
    last = { x, y }
    point(event)
  }, { capture: true })
  surface.addEventListener('contextmenu', (event) => { if (isOpen()) swallow(event) }, { capture: true })
  surface.addEventListener('wheel', (event) => {
    if (!isOpen()) return
    swallow(event)
    if (event.ctrlKey) return
    const { metrics } = geometry()
    const rows = wheel.add(event, metrics.cellHeight, metrics.rows)
    if (rows === 0) return
    onWheel(rows)
    point(event)
  }, { capture: true, passive: false })
}
