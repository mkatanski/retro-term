import { DEFAULT_SETTINGS } from '@shared/settings'
import { legendOf } from '@shared/button-legend'
import type { ChassisLayout, Circle, Rect, RotarySwitch, RoundRect } from '../../chassis/layout'
import { CellFlag } from '../../contracts/cell-grid'
import { PLAIN_SCENE, UNTOUCHED } from '../../contracts/render'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { createRenderer } from '../../gpu/renderer'
import { computeGridMetrics } from '../../gpu/text'
import { gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

/** The macOS icon grid: a 1024 px canvas with a body of 824 px in the middle. The scene draws in units of this size. */
const CANVAS = 1024
const BODY = 824
const EDGE = (CANVAS - BODY) / 2
/**
 * The size in points it is always laid out for. A larger window only gives it more pixels, so scanlines, glow and
 * shadow keep their share of the picture and a shot can be taken larger than needed and scaled down (no jagged edges).
 */
const POINTS = 512
/** Enough for the afterglow to settle. */
const FRAMES = 40
/** One warm spot among the keys. */
const LIT_KEY = 3
/** Of the power lamp: at full light it would outshine the glass at this size. */
const POWER = 0.4

type Detail = 'full' | 'small' | 'tiny'

interface Drawing {
  /** Size of the chassis' small features: lips, bevels, grain, legends. */
  readonly scale: number
  readonly fontSize: number
  /** A brighter prompt sign: at a few pixels a thin one drowns in the glow of the tube. */
  readonly bold: boolean
  readonly radius: number
  readonly recess: RoundRect
  readonly screen: RoundRect
  readonly plate: Rect | null
  readonly vents: Rect | null
  readonly knobs: readonly Circle[]
  readonly leds: readonly Circle[]
  readonly keys: readonly Rect[]
  readonly screws: readonly Circle[]
}

const circle = (cx: number, cy: number, radius: number): Circle => ({ cx, cy, radius })
const row = (count: number, x: number, pitch: number, make: (x: number) => Circle): Circle[] => Array.from({ length: count }, (_, index) => make(x + index * pitch))

/**
 * Three drawings of the same monitor, in canvas units. The smaller the icon, the less it shows and the larger it shows
 * it: scaled down, the full drawing would be a grey square with noise on it.
 */
const DRAWINGS: Readonly<Record<Detail, Drawing>> = {
  full: {
    scale: 3,
    fontSize: 187.5,
    bold: false,
    radius: 168,
    recess: { x: 150, y: 190, width: 724, height: 540, radius: 80 },
    screen: { x: 192, y: 228, width: 640, height: 464, radius: 64 },
    plate: { x: 236, y: 122, width: 220, height: 48 },
    vents: { x: 572, y: 126, width: 236, height: 40 },
    knobs: row(2, 250, 92, (x) => circle(x, 826, 36)),
    leds: row(4, 418, 30, (x) => circle(x, 826, 9)),
    // The legend above a key is wider than the key: this pitch keeps the words apart.
    keys: Array.from({ length: 5 }, (_, index) => ({ x: 552 + index * 56, y: 810, width: 34, height: 32 })),
    screws: [circle(176, 172, 21), circle(848, 172, 21), circle(176, 852, 21), circle(848, 852, 21)],
  },
  small: {
    scale: 2.4,
    fontSize: 200,
    bold: true,
    radius: 176,
    recess: { x: 140, y: 144, width: 744, height: 590, radius: 100 },
    screen: { x: 184, y: 186, width: 656, height: 506, radius: 76 },
    plate: null,
    vents: null,
    knobs: row(2, 236, 124, (x) => circle(x, 826, 46)),
    leds: [circle(470, 826, 18)],
    keys: [],
    screws: [],
  },
  tiny: {
    scale: 2,
    fontSize: 300,
    bold: true,
    radius: 184,
    recess: { x: 132, y: 132, width: 760, height: 668, radius: 124 },
    screen: { x: 180, y: 180, width: 664, height: 572, radius: 92 },
    plate: null,
    vents: null,
    knobs: [],
    leds: [],
    keys: [],
    screws: [],
  },
}

/** Far outside the canvas: the chassis has a fixed set of parts, and here the ones not wanted are put. */
const AWAY = -1e5

/** Not from computeLayout(): that one is for windows, never square, never this small. */
function iconLayout(drawing: Drawing): ChassisLayout {
  const k = POINTS / CANVAS
  const rect = (r: Rect | undefined | null): Rect => (r == null ? { x: AWAY, y: AWAY, width: 1, height: 1 } : { x: r.x * k, y: r.y * k, width: r.width * k, height: r.height * k })
  const round = (r: RoundRect): RoundRect => ({ ...rect(r), radius: r.radius * k })
  const disc = (c: Circle | undefined): Circle => (c === undefined ? { cx: AWAY, cy: AWAY, radius: 1 } : { cx: c.cx * k, cy: c.cy * k, radius: c.radius * k })
  const { knobs, leds, keys, screws } = drawing
  const none: RotarySwitch = { knob: disc(undefined), lamps: [] }
  return {
    mode: 'housing',
    drawer: null,
    window: { width: POINTS, height: POINTS },
    scale: drawing.scale * k,
    body: round({ x: EDGE, y: EDGE, width: BODY, height: BODY, radius: drawing.radius }),
    recess: round(drawing.recess),
    screen: round(drawing.screen),
    plate: rect(drawing.plate),
    vents: rect(drawing.vents),
    speaker: rect(null),
    knobs: [disc(knobs[0]), disc(knobs[1]), disc(knobs[2])],
    leds: [disc(leds[0]), disc(leds[1]), disc(leds[2]), disc(leds[3])],
    keys: Array.from({ length: 5 }, (_, index) => rect(keys[index])),
    phosphorSwitch: none,
    channelSwitch: none,
    screws: [disc(screws[0]), disc(screws[1]), disc(screws[2]), disc(screws[3])],
  }
}

/**
 * The app icon (ICON-01): the monitor with a prompt, drawn by the real renderer on a transparent square.
 * scripts/make-icon.mjs builds the icon from it; `pnpm shot 'icon?detail=full' x.png 512 512` shows it.
 * Options: ?detail=full|small|tiny, and those of settingsFromParams.
 */
const scene: LabScene = {
  async render({ canvas, width, height, dpr, params }) {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
    // On a Mac the system draws the shadow of the window; here nobody else does.
    canvas.style.filter = 'drop-shadow(0 6px 7px rgb(0 0 0 / 45%))'
    const detail: Detail = (['full', 'small', 'tiny'] as const).find((name) => name === params.get('detail')) ?? 'full'
    const drawing = DRAWINGS[detail]
    const layout = iconLayout(drawing)
    const fontSize = (drawing.fontSize * POINTS) / CANVAS
    const pixelRatio = (Math.min(width, height) * dpr) / POINTS
    const renderer = await createRenderer(canvas, { layout, dpr: pixelRatio, fontSize }, { still: true })
    const { cols, rows } = computeGridMetrics(layout.screen, fontSize, pixelRatio, layout.scale)
    const settings = { ...settingsFromParams(params), interference: 0.1 }
    const grid = gridFromLines(['>'], cols, rows)
    if (drawing.bold) grid.flags[0] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Bold
    for (let index = 0; index < FRAMES; index += 1) {
      renderer.draw({
        ...PLAIN_SCENE,
        keys: DEFAULT_SETTINGS.buttons.map((action, key) => ({ name: '', legend: legendOf(action), light: key === LIT_KEY ? 1 / POWER : 0, on: null })),
        time: index / 60,
        grid,
        cursor: { col: 2, row: 0, visible: true, style: 'block', blink: false, focused: true, movedAt: 0 },
        settings,
        signal: STEADY_SIGNAL,
        leds: { power: POWER, activity: 0, fault: 0, call: 0 },
        controls: UNTOUCHED,
        reducedMotion: true,
      })
    }
  },
}

export default scene
