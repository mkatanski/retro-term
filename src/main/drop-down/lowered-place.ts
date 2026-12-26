import type { ChassisForm, Rect, Size } from '../../renderer/chassis/layout'
import { fitSize } from '../window/window-bounds'

export interface DisplayArea {
  readonly id: number
  readonly bounds: Rect
  /** Without the menu bar and the Dock. */
  readonly workArea: Rect
}

/** Hangs from the middle of the top edge. */
export function loweredBounds(size: Size, { workArea }: DisplayArea, form: ChassisForm): Rect {
  const fitted = fitSize(size, workArea, form)
  return { x: Math.max(workArea.x, Math.round(workArea.x + (workArea.width - fitted.width) / 2)), y: workArea.y, ...fitted }
}

/** Top edge of a window that is just out of sight. */
export const raisedTop = (height: number, { bounds }: DisplayArea): number => bounds.y - height

/** Whether nothing but emptiness lies between the window and the place where it is out of sight. */
export function hasRoomAbove(window: Rect, display: DisplayArea, displays: readonly DisplayArea[]): boolean {
  const top = raisedTop(window.height, display)
  return !displays.some(
    ({ id, bounds }) =>
      id !== display.id &&
      bounds.x < window.x + window.width && bounds.x + bounds.width > window.x &&
      bounds.y < display.bounds.y && bounds.y + bounds.height > top,
  )
}

const contains = (area: Rect, x: number, y: number): boolean =>
  x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height

/** The display that holds the middle of the window. */
export const displayOf = (window: Rect, displays: readonly DisplayArea[]): DisplayArea | undefined =>
  displays.find(({ bounds }) => contains(bounds, window.x + window.width / 2, window.y + window.height / 2))
