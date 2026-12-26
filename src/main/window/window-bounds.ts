import { CHASSIS_SIZES } from '@shared/settings'
import { smallestWindow, type ChassisForm, type Rect, type Size } from '../../renderer/chassis/layout'
import { isRecord } from '../is-record'

const DEFAULT_SIZE: Size = { width: 1280, height: 960 }

/** At least this much of a window must be on a display, so that the user can grab it. */
const VISIBLE: Size = { width: 100, height: 100 }

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value))

const overlap = (a: Rect, b: Rect): Size => ({
  width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
  height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
})

/**
 * The smallest window for a chassis of this form (APP-02). On a display without room for it the chassis gives way, but
 * only down to its smallest size.
 */
export function leastSize(form: ChassisForm, area: Size): Size {
  const [wanted, last] = [smallestWindow(form), smallestWindow({ ...form, size: CHASSIS_SIZES[0] })]
  return { width: Math.max(last.width, Math.min(wanted.width, area.width)), height: Math.max(last.height, Math.min(wanted.height, area.height)) }
}

/** Where to open the window. `workAreas` lists all displays, the primary one first. */
export function resolveWindowBounds(saved: unknown, workAreas: readonly [Rect, ...Rect[]], form: ChassisForm): Rect {
  const bounds = parseBounds(saved)
  const home = bounds && findDisplay(bounds, workAreas)
  if (bounds && home) return { x: bounds.x, y: bounds.y, ...fitSize(bounds, home, form) }

  const primary = workAreas[0]
  const size = fitSize(bounds ?? DEFAULT_SIZE, primary, form)
  return {
    x: Math.max(primary.x, Math.round(primary.x + (primary.width - size.width) / 2)),
    y: Math.max(primary.y, Math.round(primary.y + (primary.height - size.height) / 2)),
    ...size,
  }
}

/** The same bounds while the user can get at the window, otherwise a place on the primary display. */
export const keepReachable = (bounds: Rect, workAreas: readonly [Rect, ...Rect[]], form: ChassisForm): Rect =>
  findDisplay(bounds, workAreas) === undefined ? resolveWindowBounds(bounds, workAreas, form) : bounds

/** The display that shows the largest part of the window, or undefined when it is out of reach. */
function findDisplay(bounds: Rect, workAreas: readonly Rect[]): Rect | undefined {
  const visible = workAreas
    .map((area) => ({ area, part: overlap(bounds, area) }))
    .filter(({ part }) => part.width >= VISIBLE.width && part.height >= VISIBLE.height)
    .sort((a, b) => b.part.width * b.part.height - a.part.width * a.part.height)
  return visible[0]?.area
}

/** The size, or as much of it as the area has room for, but never less than the smallest window. */
export function fitSize(size: Size, area: Rect, form: ChassisForm): Size {
  const least = leastSize(form, area)
  return { width: clamp(size.width, least.width, area.width), height: clamp(size.height, least.height, area.height) }
}

function parseBounds(value: unknown): Rect | null {
  if (!isRecord(value)) return null
  const [x, y, width, height] = [value.x, value.y, value.width, value.height].map((part) =>
    typeof part === 'number' && Number.isFinite(part) ? Math.round(part) : undefined,
  )
  if (x === undefined || y === undefined || width === undefined || height === undefined) return null
  // As large as it takes to find its display; fitSize() knows the least it can have.
  return { x, y, width: Math.max(width, VISIBLE.width), height: Math.max(height, VISIBLE.height) }
}
