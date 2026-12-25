import { BUTTON_COUNT } from '@shared/buttons'
import { MAX_CHANNELS } from '@shared/commands'
import { PHOSPHOR_IDS } from '@shared/settings'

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

/** A knob that stops at a lamp for each of its positions, clockwise from the lower left. */
export interface RotarySwitch {
  readonly knob: Circle
  readonly lamps: readonly Circle[]
}

export interface ChassisLayout {
  /** The body fills it. */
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
  /** Power, activity, fault, call. */
  readonly leds: readonly [Circle, Circle, Circle, Circle]
  /** The programmable ones, left to right. */
  readonly keys: readonly Rect[]
  /** In the order of PHOSPHOR_IDS. */
  readonly phosphorSwitch: RotarySwitch
  /** One position per channel. */
  readonly channelSwitch: RotarySwitch
  readonly screws: readonly [Circle, Circle, Circle, Circle]
}

/** Below this the chassis parts would overlap. */
export const MIN_WINDOW: Size = { width: 720, height: 520 }

const REFERENCE: Size = { width: 1283, height: 861 }
const MIN_SCALE = 0.62
const MAX_SCALE = 1.15
/** Corners of a macOS window: one that is sharper than its shadow and its resize corner looks broken. */
const MIN_CORNER = 16

/** Everything at the bottom right keeps these distances, in reference px, to what is right of it (CHASSIS-07). */
const CHANNEL_TO_SPEAKER = 60
const PHOSPHOR_TO_CHANNEL = 90
const KEYS_TO_PHOSPHOR = 58
const KEY_PITCH = 39
const KEY_WIDTH = 32

/** Angle of a switch at position `index` of `count`: radians, 0 is straight up, positive is clockwise. */
export const switchAngle = (index: number, count: number): number => ((index / (count - 1) - 0.5) * 270 * Math.PI) / 180

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** The single source of truth for where everything is: shaders, DOM controls and mouse mapping all read it. */
export function computeLayout(size: Size): ChassisLayout {
  const window: Size = { width: Math.max(1, size.width), height: Math.max(1, size.height) }
  const s = clamp(Math.min(window.width / REFERENCE.width, window.height / REFERENCE.height), MIN_SCALE, MAX_SCALE)

  const { width, height } = window
  const inset = (l: number, t: number, r: number, b: number, radius: number): RoundRect => ({
    x: l * s,
    y: t * s,
    width: Math.max(1, width - (l + r) * s),
    height: Math.max(1, height - (t + b) * s),
    radius: radius * s,
  })
  const circle = (cx: number, cy: number, radius: number): Circle => ({ cx, cy, radius: radius * s })

  const ventsWidth = Math.min(444 * s, width * 0.36)
  const speakerWidth = Math.min(282 * s, width * 0.23)
  const controlsY = height - 44 * s
  const rotarySwitch = (cx: number, positions: number): RotarySwitch => ({
    knob: circle(cx, controlsY, 28),
    lamps: Array.from({ length: positions }, (_, index) => {
      const angle = switchAngle(index, positions)
      return circle(cx + 36.5 * s * Math.sin(angle), controlsY - 36.5 * s * Math.cos(angle), 2.6)
    }),
  })
  const speakerX = width - 68 * s - speakerWidth
  const channelX = speakerX - CHANNEL_TO_SPEAKER * s
  const phosphorX = channelX - PHOSPHOR_TO_CHANNEL * s
  const lastKeyX = phosphorX - (KEYS_TO_PHOSPHOR + KEY_WIDTH) * s
  const key = (_: unknown, index: number): Rect => ({
    x: lastKeyX - (BUTTON_COUNT - 1 - index) * KEY_PITCH * s, y: height - 58 * s, width: KEY_WIDTH * s, height: 29 * s,
  })

  return {
    window,
    scale: s,
    body: { x: 0, y: 0, width, height, radius: Math.max(MIN_CORNER, 18 * s) },
    recess: inset(46, 83, 47, 91, 26),
    screen: inset(71, 109, 71, 110, 28),
    plate: { x: 59 * s, y: 34 * s, width: 142 * s, height: 31 * s },
    vents: { x: width - 62 * s - ventsWidth, y: 35 * s, width: ventsWidth, height: 30 * s },
    speaker: { x: speakerX, y: height - 62 * s, width: speakerWidth, height: 35 * s },
    knobs: [
      circle(88 * s, controlsY, 28),
      circle(161 * s, controlsY, 28),
      circle(234 * s, controlsY, 28),
    ],
    leds: [
      circle(331 * s, controlsY, 6),
      circle(357 * s, controlsY, 6),
      circle(383 * s, controlsY, 6),
      circle(409 * s, controlsY, 6),
    ],
    keys: Array.from({ length: BUTTON_COUNT }, key),
    phosphorSwitch: rotarySwitch(phosphorX, PHOSPHOR_IDS.length),
    channelSwitch: rotarySwitch(channelX, MAX_CHANNELS),
    screws: [
      circle(19 * s, 26 * s, 7),
      circle(width - 20 * s, 26 * s, 7),
      circle(19 * s, height - 19 * s, 7),
      circle(width - 20 * s, height - 19 * s, 7),
    ],
  }
}
