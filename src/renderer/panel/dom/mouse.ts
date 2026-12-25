import { WheelSteps } from '../../input/wheel-steps'
import type { HitArea } from '../draw/surface'
import type { Happening } from '../model/events'
import type { PanelState } from '../model/state'
import { areaAt, cursorFor, doublePress, hovered, isSameSpot, isSecondHalf, move, press, type Drag, type Point, type Press } from './gestures'

/** For the rare wheel that counts in pages. */
const LINES_PER_PAGE = 10

export interface MouseOptions {
  /** The layer that takes the mouse over the glass. */
  readonly layer: HTMLElement
  /** A point of the window on the flat picture. */
  readonly toPicture: (client: Point) => Point
  readonly areas: () => readonly HitArea[]
  readonly state: () => PanelState
  /** Px of one row, for the wheel. */
  readonly rowHeight: () => number
  readonly send: (event: Happening) => void
}

/** Turns what the mouse does on the glass into events of the screen. Returns a function that stops it. */
export function watchMouse({ layer, toPicture, areas, state, rowHeight, send }: MouseOptions): () => void {
  let drag: Drag | null = null
  /** The last press, until the pointer has been elsewhere or the wheel has turned: then the next one is a new click. */
  let pressedBefore: Press | null = null
  const wheel = new WheelSteps()
  const at = (event: MouseEvent): { readonly point: Point; readonly area: HitArea | null } => {
    const point = toPicture({ x: event.clientX, y: event.clientY })
    return { point, area: areaAt(areas(), point) }
  }
  const hover = (area: HitArea | null): void => {
    // Compared with what the screen marks, not with the last event: a key press takes the mark away.
    const [next, marked] = [hovered(area), state()]
    if (next.row !== marked.hover || next.key !== marked.hoverKey) send({ type: 'hover', ...next })
    if (area?.target.kind === 'option' && area.target.index !== marked.picker?.marked) send({ type: 'mark', index: area.target.index })
    layer.dataset.cursor = cursorFor(area)
  }

  const down = (event: PointerEvent): void => {
    // The keyboard stays where it is: the focus is the drawn one.
    event.preventDefault()
    if (event.button !== 0) return
    const { point, area } = at(event)
    const now: Press = { x: event.clientX, y: event.clientY, at: event.timeStamp, target: area?.target ?? null }
    const second = isSecondHalf(now, pressedBefore)
    pressedBefore = now
    if (second) return
    const pressed = press(area, point, state())
    drag = pressed.drag
    if (drag !== null) layer.setPointerCapture(event.pointerId)
    pressed.events.forEach(send)
  }
  const up = (event: PointerEvent): void => {
    if (drag === null) return
    const needle = drag.kind === 'needle'
    drag = null
    if (layer.hasPointerCapture(event.pointerId)) layer.releasePointerCapture(event.pointerId)
    if (needle) send({ type: 'drop' })
  }
  const moved = (event: PointerEvent): void => {
    // The button may have come up where this layer could not hear it, as when the screen closed meanwhile.
    if ((event.buttons & 1) === 0) up(event)
    if (pressedBefore !== null && !isSameSpot(pressedBefore, { x: event.clientX, y: event.clientY })) pressedBefore = null
    const { point, area } = at(event)
    if (drag === null) {
      hover(area)
      return
    }
    const next = move(drag, area, point)
    drag = next.drag
    next.events.forEach(send)
  }
  const left = (): void => {
    if (drag === null) hover(null)
  }
  const double = (event: MouseEvent): void => {
    const happening = doublePress(at(event).area)
    if (happening !== null) send(happening)
  }
  const wheeled = (event: WheelEvent): void => {
    event.preventDefault()
    pressedBefore = null
    const lines = wheel.add(event, rowHeight(), LINES_PER_PAGE)
    if (lines === 0) return
    send({ type: 'wheel', lines })
    if (drag === null) hover(at(event).area)
  }
  const keep = (event: Event): void => {
    event.preventDefault()
  }

  layer.addEventListener('pointerdown', down)
  layer.addEventListener('pointermove', moved)
  layer.addEventListener('pointerup', up)
  layer.addEventListener('pointercancel', up)
  layer.addEventListener('pointerleave', left)
  layer.addEventListener('dblclick', double)
  layer.addEventListener('wheel', wheeled, { passive: false })
  layer.addEventListener('mousedown', keep)
  layer.addEventListener('contextmenu', keep)
  return () => {
    layer.removeEventListener('pointerdown', down)
    layer.removeEventListener('pointermove', moved)
    layer.removeEventListener('pointerup', up)
    layer.removeEventListener('pointercancel', up)
    layer.removeEventListener('pointerleave', left)
    layer.removeEventListener('dblclick', double)
    layer.removeEventListener('wheel', wheeled)
    layer.removeEventListener('mousedown', keep)
    layer.removeEventListener('contextmenu', keep)
  }
}
