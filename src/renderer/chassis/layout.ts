/** All geometry is in CSS px, origin at the window's top-left corner. */
export interface Size {
  readonly width: number
  readonly height: number
}

export interface Rect extends Size {
  readonly x: number
  readonly y: number
}

export interface RoundRect extends Rect {
  readonly radius: number
}

export interface Circle {
  readonly cx: number
  readonly cy: number
  readonly radius: number
}

export interface ChassisLayout {
  readonly window: Size
  /** Size of one reference pixel; every bezel dimension is multiplied by it. */
  readonly scale: number
  readonly body: RoundRect
  /** Dark recess around the tube. */
  readonly recess: RoundRect
  /** The visible glass. */
  readonly screen: RoundRect
  readonly plate: Rect
  readonly vents: Rect
  readonly speaker: Rect
  readonly knobs: readonly [Circle, Circle, Circle]
  readonly leds: readonly [Circle, Circle, Circle]
  readonly buttons: readonly [Rect, Rect, Rect, Rect]
  readonly screws: readonly [Circle, Circle, Circle, Circle]
}

/** Below this the chassis parts would overlap. */
export const MIN_WINDOW: Size = { width: 720, height: 520 }

/** Transparent rim that holds the chassis' soft shadow. */
export const WINDOW_MARGIN = 14

const REFERENCE: Size = { width: 1283, height: 861 }
const MIN_SCALE = 0.62
const MAX_SCALE = 1.15

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** The single source of truth for where everything is: shaders, DOM controls and mouse mapping all read it. */
export function computeLayout(size: Size): ChassisLayout {
  const window: Size = { width: Math.max(1, size.width), height: Math.max(1, size.height) }
  const s = clamp(Math.min(window.width / REFERENCE.width, window.height / REFERENCE.height), MIN_SCALE, MAX_SCALE)

  const left = WINDOW_MARGIN
  const top = WINDOW_MARGIN
  const width = Math.max(1, window.width - 2 * WINDOW_MARGIN)
  const height = Math.max(1, window.height - 2 * WINDOW_MARGIN)
  const right = left + width
  const bottom = top + height

  const inset = (l: number, t: number, r: number, b: number, radius: number): RoundRect => ({
    x: left + l * s,
    y: top + t * s,
    width: Math.max(1, width - (l + r) * s),
    height: Math.max(1, height - (t + b) * s),
    radius: radius * s,
  })
  const circle = (cx: number, cy: number, radius: number): Circle => ({ cx, cy, radius: radius * s })

  const ventsWidth = Math.min(444 * s, width * 0.36)
  const speakerWidth = Math.min(282 * s, width * 0.23)
  const controlsY = bottom - 44 * s
  const buttonsX = left + width / 2 - 74.5 * s
  const button = (index: number): Rect => ({ x: buttonsX + index * 39 * s, y: bottom - 58 * s, width: 32 * s, height: 29 * s })

  return {
    window,
    scale: s,
    body: { x: left, y: top, width, height, radius: 18 * s },
    recess: inset(46, 83, 47, 91, 26),
    screen: inset(71, 109, 71, 110, 28),
    plate: { x: left + 59 * s, y: top + 34 * s, width: 142 * s, height: 31 * s },
    vents: { x: right - 62 * s - ventsWidth, y: top + 35 * s, width: ventsWidth, height: 30 * s },
    speaker: { x: right - 68 * s - speakerWidth, y: bottom - 62 * s, width: speakerWidth, height: 35 * s },
    knobs: [
      circle(left + 88 * s, controlsY, 28),
      circle(left + 161 * s, controlsY, 28),
      circle(left + 234 * s, controlsY, 28),
    ],
    leds: [
      circle(left + 331 * s, controlsY, 6),
      circle(left + 357 * s, controlsY, 6),
      circle(left + 383 * s, controlsY, 6),
    ],
    buttons: [button(0), button(1), button(2), button(3)],
    screws: [
      circle(left + 19 * s, top + 26 * s, 7),
      circle(right - 20 * s, top + 26 * s, 7),
      circle(left + 19 * s, bottom - 19 * s, 7),
      circle(right - 20 * s, bottom - 19 * s, 7),
    ],
  }
}
