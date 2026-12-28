import { rowOf } from '../catalog/rows'
import { sliderValue } from '../catalog/values'
import type { HitArea, Target } from '../draw/surface'
import type { Happening } from '../model/events'
import type { PanelState } from '../model/state'

export interface Point {
  readonly x: number
  readonly y: number
}

/** Px round the needle within which a press takes it without moving it. */
const NEEDLE_REACH = 8
/** Px the pointer must move before a drag changes anything, so that a sagging picture does not creep. */
const DRAG_THRESHOLD = 1

/** What is being dragged: a needle, or the frame of a choice or of the dial. */
export type Drag =
  | {
      readonly kind: 'needle'
      readonly row: string
      /** Where 0 and 100 lie. */
      readonly from: number
      readonly to: number
      readonly startX: number
      /** Px from the needle to the place where it was taken: it keeps that distance to the pointer. */
      readonly offset: number
      readonly moved: boolean
    }
  | { readonly kind: 'frame'; readonly row: string | null }

/** The topmost area at a point of the picture. */
export const areaAt = (areas: readonly HitArea[], { x, y }: Point): HitArea | null =>
  areas.findLast((area) => x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height) ?? null

const valueAt = (x: number, from: number, to: number): number => Math.min(100, Math.max(0, Math.round(((x - from) / (to - from)) * 100)))

export interface Pressed {
  readonly events: readonly Happening[]
  readonly drag: Drag | null
}

const NOTHING: Pressed = { events: [], drag: null }
const only = (event: Happening): Pressed => ({ events: [event], drag: null })

/** What a press of the main button means. */
export function press(area: HitArea | null, point: Point, state: PanelState): Pressed {
  if (area === null) return NOTHING
  const { target } = area
  switch (target.kind) {
    case 'tab': return { events: [{ type: 'page', page: target.page }], drag: { kind: 'frame', row: null } }
    case 'stop': return { events: [{ type: 'pick', row: target.row, index: target.index }], drag: { kind: 'frame', row: target.row } }
    case 'hint': return only({ type: 'hint', hint: target.hint })
    case 'button': return only({ type: 'button', button: target.button })
    case 'cap': return only({ type: 'cap', key: target.key })
    case 'notch': return only({ type: 'scroll-to', line: target.line })
    case 'call': return only({ type: 'answer' })
    case 'option': return only({ type: 'choose', index: target.index })
    case 'letter': return only({ type: 'caret', at: target.at })
    // Beside the letters it means their end.
    case 'writing': return only({ type: 'caret', at: Infinity })
    case 'row': {
      const { row, part } = target
      if (part === 'scale' && area.from !== undefined && area.to !== undefined) {
        const shown = rowOf(row)
        const needle = shown?.kind === 'slider' ? area.from + ((area.to - area.from) * sliderValue(shown, state.settings)) / 100 : Infinity
        const taken = Math.abs(point.x - needle) <= NEEDLE_REACH
        return {
          events: [{ type: 'grab', row, value: taken ? null : valueAt(point.x, area.from, area.to) }],
          drag: { kind: 'needle', row, from: area.from, to: area.to, startX: point.x, offset: taken ? point.x - needle : 0, moved: false },
        }
      }
      if (part === 'reading') return only({ type: 'type', row })
      if (part === 'switch') return only({ type: 'flip', row })
      if (part === 'button' || part === 'caps' || part === 'list') return only({ type: 'activate', row })
      return only({ type: 'focus', row })
    }
    default: return NOTHING
  }
}

/** What a move of the pressed pointer means. Only x counts for a needle. */
export function move(drag: Drag, area: HitArea | null, point: Point): Pressed {
  if (drag.kind === 'needle') {
    if (!drag.moved && Math.abs(point.x - drag.startX) < DRAG_THRESHOLD) return { events: [], drag }
    return { events: [{ type: 'drag', value: valueAt(point.x - drag.offset, drag.from, drag.to) }], drag: { ...drag, moved: true } }
  }
  const target = area?.target
  if (target?.kind === 'tab' && drag.row === null) return { events: [{ type: 'page', page: target.page }], drag }
  if (target?.kind === 'stop' && target.row === drag.row) return { events: [{ type: 'pick', row: target.row, index: target.index }], drag }
  return { events: [], drag }
}

/** What a double click means: on a row with a shortcut it opens the recorder, on one with a list the list. */
export function doublePress(area: HitArea | null): Happening | null {
  const target = area?.target
  if (target?.kind !== 'row') return null
  const kind = rowOf(target.row)?.kind
  return kind === 'shortcut' || kind === 'list' ? { type: 'activate', row: target.row } : null
}

const rowUnder = (target: Target | undefined): string | null =>
  (target?.kind === 'row' || target?.kind === 'stop' ? target.row : null)

/** What the resting pointer is on. */
export const hovered = (area: HitArea | null): { readonly row: string | null; readonly key: string | null } =>
  ({ row: rowUnder(area?.target), key: area?.target.kind === 'cap' ? area.target.key : null })

/** Px and milliseconds within which a second press belongs to the first. */
const [SAME_SPOT, SAME_CLICK] = [4, 500]

export const isSameSpot = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) < SAME_SPOT

/** A press of the main button, in the window. */
export interface Press extends Point {
  /** Milliseconds. */
  readonly at: number
  readonly target: Target | null
}

/** Things that come and go under a pointer that rests. */
const isPassing = (target: Target | null): boolean => target?.kind === 'option' || target?.kind === 'button'

/**
 * Whether a press only is the second half of a double click whose first half has opened or closed something: a list, or
 * the question about one of its entries. What lies under the pointer now, that or the row below it, is not meant.
 */
export const isSecondHalf = (now: Press, before: Press | null): boolean =>
  before !== null && (isPassing(now.target) || isPassing(before.target)) && now.target?.kind !== before.target?.kind && now.at - before.at < SAME_CLICK && isSameSpot(now, before)

/** The pointer the place asks for. */
export function cursorFor(area: HitArea | null): 'default' | 'pointer' | 'grab' | 'text' {
  const target = area?.target
  if (target === undefined || target.kind === 'drawer' || target.kind === 'status' || target.kind === 'find') return 'default'
  if (target.kind === 'writing' || target.kind === 'letter') return 'text'
  if (target.kind === 'row') return target.part === 'scale' ? 'grab' : 'pointer'
  return 'pointer'
}
