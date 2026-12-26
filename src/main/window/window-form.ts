import type { BrowserWindow } from 'electron'
import { housingAround, type ChassisForm, type Rect } from '../../renderer/chassis/layout'
import { leastSize } from './window-bounds'

export type FormedWindow = Pick<BrowserWindow, 'getBounds' | 'setBounds' | 'setMinimumSize' | 'isMaximized'>

export interface WindowFormOptions {
  readonly window: FormedWindow
  /** That the settings ask for: never full screen. */
  readonly form: () => ChassisForm
  /** The display of these bounds without the menu bar and the Dock. */
  readonly workAreaOf: (bounds: Rect) => Rect
  /** In full screen or on its way down from the top edge the window has bounds that are not the user's. */
  readonly isAway: () => boolean
}

interface Stretch {
  readonly start: number
  readonly length: number
}

/** Moves both ends, but none over an end of the room that it has not crossed before: then the other gives way. */
function stretch({ start, length }: Stretch, before: number, after: number, room: Stretch): Stretch {
  const [roomEnd, oldEnd] = [room.start + room.length, start + length]
  let [from, to] = [start - before, oldEnd + after]
  if (from < room.start && start >= room.start) [from, to] = [room.start, to + room.start - from]
  if (to > roomEnd && oldEnd <= roomEnd) [from, to] = [Math.max(from - (to - roomEnd), Math.min(start, room.start)), roomEnd]
  return { start: from, length: to - from }
}

/** The window with the housing around it or without, with the tube in the same place on the display (APP-14). */
export function withHousing(bounds: Rect, size: number, sign: 1 | -1, area: Rect): Rect {
  const { left, top, right, bottom } = housingAround(size)
  const x = stretch({ start: bounds.x, length: bounds.width }, sign * left, sign * right, { start: area.x, length: area.width })
  const y = stretch({ start: bounds.y, length: bounds.height }, sign * top, sign * bottom, { start: area.y, length: area.height })
  return { x: x.start, y: y.start, width: x.length, height: y.length }
}

const rounded = ({ x, y, width, height }: Rect): Rect => {
  const [left, top] = [Math.round(x), Math.round(y)]
  return { x: left, y: top, width: Math.round(x + width) - left, height: Math.round(y + height) - top }
}

/** Keeps the window large enough for its chassis (APP-02), and takes the housing off it and puts it back (APP-14). */
export class WindowForm {
  readonly #options: WindowFormOptions
  /** The one that the bounds of the window were made for. */
  #known: ChassisForm

  constructor(options: WindowFormOptions) {
    this.#options = options
    this.#known = options.form()
  }

  /** The settings have changed, or the window may have come back to its own bounds. */
  update(): void {
    const { window, form, workAreaOf, isAway } = this.#options
    const [next, previous] = [form(), this.#known]
    if (next.mode === previous.mode && next.size === previous.size) return
    const bounds = window.getBounds()
    const area = workAreaOf(bounds)
    const least = leastSize(next, area)
    window.setMinimumSize(least.width, least.height)
    if (isAway()) return
    this.#known = next

    const fills = window.isMaximized() || (bounds.width >= area.width && bounds.height >= area.height)
    const isSame = fills || next.mode === previous.mode
    const wanted = isSame ? bounds : next.mode === 'compact' ? withHousing(bounds, previous.size, -1, area) : withHousing(bounds, next.size, 1, area)
    const { x, y, width, height } = rounded(wanted)
    const grown: Rect = { x, y, width: Math.max(width, least.width), height: Math.max(height, least.height) }
    if (grown.x !== bounds.x || grown.y !== bounds.y || grown.width !== bounds.width || grown.height !== bounds.height) window.setBounds(grown)
  }
}
