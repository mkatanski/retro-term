import { BUTTON_COUNT } from '@shared/buttons'
import { MAX_CHANNELS } from '@shared/commands'
import { CHASSIS_SIZES, PHOSPHOR_IDS, type Settings } from '@shared/settings'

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

/** Where the parts of a piece of chassis are. A part that is not there has no size (isThere). */
export interface ChassisPlan {
  /** What is drawn: the window, or the drawer. */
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

/** The controls where there is no housing to hold them: they come out of the lower edge of the window (CTRL-11). */
export interface Drawer {
  /** In the window, when it is all the way out. */
  readonly place: Rect
  /** Its parts, from its own top-left corner. It has no tube. */
  readonly panel: ChassisPlan
}

export interface ChassisLayout extends ChassisPlan {
  readonly mode: ChassisMode
  /** Null while the housing has the controls. */
  readonly drawer: Drawer | null
}

/** `full-screen` is a space of macOS that the window has to itself, never a window that is as large as its display. */
export const CHASSIS_MODES = ['housing', 'compact', 'full-screen'] as const
export type ChassisMode = (typeof CHASSIS_MODES)[number]

export interface ChassisForm {
  readonly mode: ChassisMode
  /** One of CHASSIS_SIZES. */
  readonly size: number
}

export const HOUSING: ChassisForm = { mode: 'housing', size: 1 }

/** What the user wants, unless the window has a space of macOS to itself. */
export const formOf = ({ chassisSize, compact }: Pick<Settings, 'chassisSize' | 'compact'>, isFullScreen = false): ChassisForm =>
  ({ mode: isFullScreen ? 'full-screen' : compact ? 'compact' : 'housing', size: chassisSize })

interface Edges {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

// All of these are reference px.
/** From the edge of the body to the recess. */
const METAL: Edges = { left: 46, top: 83, right: 47, bottom: 91 }
/** From the edge of the recess to the glass. */
const SURROUND: Edges = { left: 25, top: 26, right: 24, bottom: 19 }
const NONE: Edges = { left: 0, top: 0, right: 0, bottom: 0 }
/** Beyond the edges of a display: nobody shall see where the lip begins there. */
const OVERHANG = 4
const RECESS_RADIUS = 26
const SCREEN_RADIUS = 28
/** Distance between the glass and the text. */
export const TEXT_INSET = 36

/** The least room for text, in CSS px: what the settings screen needs (PANEL-07). The chassis gives way before it does. */
const LEAST_TEXT: Size = { width: 588, height: 340 }
/** Corners of a macOS window: one that is sharper than its shadow and its resize corner looks broken. */
const MIN_CORNER = 16

/** Everything at the bottom right keeps these distances to what is right of it (CHASSIS-07). */
const SPEAKER_TO_EDGE = 68
const SPEAKER_WIDTH = 282
const CHANNEL_TO_SPEAKER = 60
const CHANNEL_TO_EDGE = 88
const PHOSPHOR_TO_CHANNEL = 90
const KEYS_TO_PHOSPHOR = 58
const KEY_PITCH = 39
const KEY_WIDTH = 32
const KNOB_RADIUS = 28
const SWITCH_ARC = 36.5
const SWITCH_LAMP = 2.6
/** A switch with its lamps reaches this far from its middle. */
const SWITCH_REACH = 39.5
const KNOBS_END = 262
const LEDS_END = 415
const PLATE: Size = { width: 142, height: 31 }
const VENTS: Rect = { x: 62, y: 35, width: 444, height: 30 }
/** Between two groups of parts that have to come close. */
const LEAST_GAP = 20
const DRAWER_HEIGHT = 96
/** Room left and right of the drawer. */
const DRAWER_MARGIN = 12

const FAR = -10_000
/** No size, and so far off that no light and no shadow of it arrives. */
const NO_RECT: Rect = { x: FAR, y: FAR, width: 0, height: 0 }
const NO_ROUND_RECT: RoundRect = { ...NO_RECT, width: 1, height: 1, radius: 0 }
const NO_CIRCLE: Circle = { cx: FAR, cy: FAR, radius: 0 }

export const isThere = (part: Rect | Circle): boolean => ('cx' in part ? part.radius : part.width) > 0

/** Angle of a switch at position `index` of `count`: radians, 0 is straight up, positive is clockwise. */
export const switchAngle = (index: number, count: number): number => ((index / (count - 1) - 0.5) * 270 * Math.PI) / 180

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** Between the edges of the window and the glass. */
function edgesOf(mode: ChassisMode): Edges {
  const metal = mode === 'housing' ? METAL : NONE
  return {
    left: metal.left + SURROUND.left, top: metal.top + SURROUND.top, right: metal.right + SURROUND.right, bottom: metal.bottom + SURROUND.bottom,
  }
}

const across = ({ left, right }: Edges): number => left + right + 2 * TEXT_INSET
const down = ({ top, bottom }: Edges): number => top + bottom + 2 * TEXT_INSET

/** Below this there would be no room for the settings screen. */
export function smallestWindow({ mode, size }: ChassisForm): Size {
  const edges = edgesOf(mode)
  return { width: Math.ceil(across(edges) * size + LEAST_TEXT.width), height: Math.ceil(down(edges) * size + LEAST_TEXT.height) }
}

/** What the housing adds to the compact monitor on each side, CSS px. */
export const housingAround = (size: number): Edges =>
  ({ left: METAL.left * size, top: METAL.top * size, right: METAL.right * size, bottom: METAL.bottom * size })

/** The size that was asked for, unless the window is too small for it: then the tube goes first. */
function scaleFor(window: Size, { mode, size }: ChassisForm): number {
  const edges = edgesOf(mode)
  const fits = Math.min((window.width - LEAST_TEXT.width) / across(edges), (window.height - LEAST_TEXT.height) / down(edges))
  return clamp(fits, CHASSIS_SIZES[0], size)
}

/** Which of the parts that can be missing a row of controls has. */
interface Fitting {
  readonly plate: boolean
  readonly keys: boolean
  readonly leds: boolean
  readonly speaker: boolean
  /** All that the row needs. */
  readonly width: number
}

/** The knobs and the switches are always there; the others are, in the order of their use, as long as there is room for them whole. */
function fit(width: number, wantsPlate: boolean): Fitting {
  let used = KNOBS_END + LEAST_GAP + SWITCH_REACH + PHOSPHOR_TO_CHANNEL + CHANNEL_TO_EDGE
  const take = (more: number): boolean => {
    if (used + more > width) return false
    used += more
    return true
  }
  const keys = take(KEYS_TO_PHOSPHOR + KEY_WIDTH + (BUTTON_COUNT - 1) * KEY_PITCH - SWITCH_REACH)
  const plate = wantsPlate && take(PLATE.width + LEAST_GAP)
  const leds = take(LEDS_END - KNOBS_END)
  const speaker = take(SPEAKER_TO_EDGE + SPEAKER_WIDTH + CHANNEL_TO_SPEAKER - CHANNEL_TO_EDGE)
  return { plate, keys, leds, speaker, width: used }
}

type Controls = Pick<ChassisPlan, 'speaker' | 'knobs' | 'leds' | 'keys' | 'phosphorSwitch' | 'channelSwitch'>

const noSwitch = (positions: number): RotarySwitch => ({ knob: NO_CIRCLE, lamps: Array.from({ length: positions }, () => NO_CIRCLE) })

const NO_CONTROLS: Controls = {
  speaker: NO_RECT,
  knobs: [NO_CIRCLE, NO_CIRCLE, NO_CIRCLE],
  leds: [NO_CIRCLE, NO_CIRCLE, NO_CIRCLE, NO_CIRCLE],
  keys: Array.from({ length: BUTTON_COUNT }, () => NO_RECT),
  phosphorSwitch: noSwitch(PHOSPHOR_IDS.length),
  channelSwitch: noSwitch(MAX_CHANNELS),
}
const NO_SCREWS: ChassisPlan['screws'] = [NO_CIRCLE, NO_CIRCLE, NO_CIRCLE, NO_CIRCLE]

/** The row of controls along the lower edge of a piece of chassis. */
function controlsOf({ width, height }: Size, s: number, has: Fitting): Controls {
  const circle = (cx: number, cy: number, radius: number): Circle => ({ cx, cy, radius: radius * s })
  const y = height - 44 * s
  const rotarySwitch = (cx: number, positions: number): RotarySwitch => ({
    knob: circle(cx, y, KNOB_RADIUS),
    lamps: Array.from({ length: positions }, (_, index) => {
      const angle = switchAngle(index, positions)
      return circle(cx + SWITCH_ARC * s * Math.sin(angle), y - SWITCH_ARC * s * Math.cos(angle), SWITCH_LAMP)
    }),
  })
  const speakerX = width - (SPEAKER_TO_EDGE + SPEAKER_WIDTH) * s
  const channelX = has.speaker ? speakerX - CHANNEL_TO_SPEAKER * s : width - CHANNEL_TO_EDGE * s
  const phosphorX = channelX - PHOSPHOR_TO_CHANNEL * s
  const lastKeyX = phosphorX - (KEYS_TO_PHOSPHOR + KEY_WIDTH) * s
  const key = (_: unknown, index: number): Rect => ({
    x: lastKeyX - (BUTTON_COUNT - 1 - index) * KEY_PITCH * s, y: height - 58 * s, width: KEY_WIDTH * s, height: 29 * s,
  })
  return {
    speaker: has.speaker ? { x: speakerX, y: height - 62 * s, width: SPEAKER_WIDTH * s, height: 35 * s } : NO_RECT,
    knobs: [circle(88 * s, y, KNOB_RADIUS), circle(161 * s, y, KNOB_RADIUS), circle(234 * s, y, KNOB_RADIUS)],
    leds: has.leds ? [circle(331 * s, y, 6), circle(357 * s, y, 6), circle(383 * s, y, 6), circle(409 * s, y, 6)] : NO_CONTROLS.leds,
    keys: has.keys ? Array.from({ length: BUTTON_COUNT }, key) : NO_CONTROLS.keys,
    phosphorSwitch: rotarySwitch(phosphorX, PHOSPHOR_IDS.length),
    channelSwitch: rotarySwitch(channelX, MAX_CHANNELS),
  }
}

const screwsOf = ({ width, height }: Size, s: number, top: number): ChassisPlan['screws'] => [
  { cx: 19 * s, cy: top * s, radius: 7 * s },
  { cx: width - 20 * s, cy: top * s, radius: 7 * s },
  { cx: 19 * s, cy: height - 19 * s, radius: 7 * s },
  { cx: width - 20 * s, cy: height - 19 * s, radius: 7 * s },
]

/** As wide as its parts, in the middle of the lower edge. Whole px, so that nothing in it is blurred. */
function drawerOf(window: Size, s: number): Drawer {
  const has = fit((window.width - 1) / s - 2 * DRAWER_MARGIN, true)
  const size: Size = { width: Math.ceil(has.width * s), height: Math.ceil(DRAWER_HEIGHT * s) }
  const controls = controlsOf(size, s, has)
  const plateX = (has.leds ? LEDS_END : KNOBS_END) + LEAST_GAP
  const radius = 18 * s
  return {
    place: { x: Math.round((window.width - size.width) / 2), y: window.height - size.height, ...size },
    panel: {
      ...controls,
      window: size,
      scale: s,
      // The lower corners are left behind in the monitor.
      body: { x: 0, y: 0, width: size.width, height: size.height + radius, radius },
      recess: NO_ROUND_RECT,
      screen: NO_ROUND_RECT,
      plate: has.plate ? { x: plateX * s, y: size.height - (44 + PLATE.height / 2) * s, width: PLATE.width * s, height: PLATE.height * s } : NO_RECT,
      vents: NO_RECT,
      screws: screwsOf(size, s, 19),
    },
  }
}

/** The single source of truth for where everything is: shaders, DOM controls and mouse mapping all read it. */
export function computeLayout(size: Size, form: ChassisForm = HOUSING): ChassisLayout {
  const window: Size = { width: Math.max(1, size.width), height: Math.max(1, size.height) }
  const { width, height } = window
  const { mode } = form
  const s = scaleFor(window, form)
  const inset = ({ left, top, right, bottom }: Edges, radius: number): RoundRect => ({
    x: left * s,
    y: top * s,
    width: Math.max(1, width - (left + right) * s),
    height: Math.max(1, height - (top + bottom) * s),
    radius,
  })
  const screen = inset(edgesOf(mode), SCREEN_RADIUS * s)
  if (mode !== 'housing') {
    const body = mode === 'compact'
      ? inset(NONE, Math.max(MIN_CORNER, RECESS_RADIUS * s))
      : inset({ left: -OVERHANG, top: -OVERHANG, right: -OVERHANG, bottom: -OVERHANG }, 0)
    return {
      ...NO_CONTROLS, mode, window, scale: s, body, recess: body, screen, plate: NO_RECT, vents: NO_RECT, screws: NO_SCREWS, drawer: drawerOf(window, s),
    }
  }

  const hasVents = 59 + PLATE.width + 2 * LEAST_GAP + VENTS.width + VENTS.x <= width / s
  return {
    ...controlsOf(window, s, fit(width / s, false)),
    mode,
    window,
    scale: s,
    body: inset(NONE, Math.max(MIN_CORNER, 18 * s)),
    recess: inset(METAL, RECESS_RADIUS * s),
    screen,
    plate: { x: 59 * s, y: 34 * s, width: PLATE.width * s, height: PLATE.height * s },
    vents: hasVents ? { x: width - (VENTS.x + VENTS.width) * s, y: VENTS.y * s, width: VENTS.width * s, height: VENTS.height * s } : NO_RECT,
    screws: screwsOf(window, s, 26),
    drawer: null,
  }
}
