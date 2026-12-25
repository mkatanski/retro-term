/** x and y in the units of the scene: columns and rows of its area, or those of its `view`. */
export type Position = readonly [x: number, y: number]

/** Cells of the terminal. A negative column or row counts from the right or lower edge. */
export interface SceneArea {
  readonly col: number
  readonly row: number
  readonly cols: number
  readonly rows: number
}

interface ElementBase {
  /** Unique in its scene; elements without one are called #0, #1 and so on by their place in the list. */
  readonly id: string
  /** Seconds of one on and one off together; 0 for steady. */
  readonly blink: number
}

/** How a line glows. */
interface Drawn extends ElementBase {
  /** 1 is the light of text, less is dimmer, up to 2 is hotter. */
  readonly light: number
  /** CSS px at the size of the reference window; grows with the monitor. */
  readonly width: number
  /** Degrees a second, clockwise, around the middle of the element. */
  readonly spin: number
}

/** Closed shapes can be filled the way a beam does it, with lines side by side: the light of those lines, 0 for none. */
interface Filled extends Drawn {
  readonly fill: number
}

export const TEXT_TONES = ['dim', 'normal', 'bright', 'inverse'] as const
export type TextTone = (typeof TEXT_TONES)[number]
export const TEXT_ALIGNS = ['left', 'center', 'right'] as const
export type TextAlign = (typeof TEXT_ALIGNS)[number]

/** Letters stand in the cells of the terminal: they go to the one the position is in. */
export interface TextElement extends ElementBase {
  readonly type: 'text'
  readonly at: Position
  readonly text: string
  readonly align: TextAlign
  readonly tone: TextTone
}

export interface LineElement extends Drawn {
  readonly type: 'line'
  readonly points: readonly Position[]
}

export interface PolygonElement extends Filled {
  readonly type: 'polygon'
  readonly points: readonly Position[]
}

export interface RectElement extends Filled {
  readonly type: 'rect'
  readonly at: Position
  readonly size: Position
}

export interface CircleElement extends Filled {
  readonly type: 'circle'
  readonly center: Position
  readonly radius: number
}

/** Degrees; 0 is straight up, clockwise. */
export interface ArcElement extends Drawn {
  readonly type: 'arc'
  readonly center: Position
  readonly radius: number
  readonly from: number
  readonly to: number
}

export interface DotElement extends Drawn {
  readonly type: 'dot'
  readonly at: Position
}

export interface SonarRing {
  /** 0..1 of the radius. */
  readonly at: number
  /** Written beside it; '' for none. */
  readonly label: string
}

export interface SonarEcho {
  /** An echo with the same name is the same thing: it moves when the beam strikes it next. */
  readonly id: string
  /** Degrees; 0 is straight up, clockwise. */
  readonly bearing: number
  /** 0..1 of the radius. */
  readonly distance: number
  /** 0..1. */
  readonly size: number
  /** Light it keeps between two passes of the beam, 0..1. */
  readonly light: number
  /** Written beside it, with a mark around the echo; '' for none. Those that come first in the list get the best places. */
  readonly label: string
}

/** A turning beam that makes echoes light up. Echoes change, come and go when the beam strikes them. */
export interface SonarElement extends ElementBase {
  readonly type: 'sonar'
  readonly center: Position
  readonly radius: number
  /** Seconds of one turn; 0 for no beam. */
  readonly sweep: number
  readonly rings: readonly SonarRing[]
  /** Ticks on the rim, a cross, and 000, 090, 180, 270 where there is room. */
  readonly scale: boolean
  readonly echoes: readonly SonarEcho[]
}

export const CHART_KINDS = ['line', 'bars', 'area'] as const
export type ChartKind = (typeof CHART_KINDS)[number]

/** The newest value is at the right. `scene.update` can push values; the chart glides to the left as they come. */
export interface ChartElement extends Drawn {
  readonly type: 'chart'
  readonly at: Position
  readonly size: Position
  readonly kind: ChartKind
  readonly values: readonly number[]
  /** So many values fit side by side. */
  readonly capacity: number
  /** The lower and the upper edge; null fits it to the values. */
  readonly min: number | null
  readonly max: number | null
  /** Lines across and down behind it, not counting the frame; null for no frame either. */
  readonly grid: Position | null
}

/** A dial with a needle that follows its value with a little inertia. */
export interface GaugeElement extends Drawn {
  readonly type: 'gauge'
  readonly center: Position
  readonly radius: number
  readonly value: number
  readonly min: number
  readonly max: number
  /** Spaces between the long ticks. */
  readonly ticks: number
  /** Written under the needle; '' for none. */
  readonly label: string
}

export type SceneElement =
  | TextElement | LineElement | PolygonElement | RectElement | CircleElement | ArcElement | DotElement
  | SonarElement | ChartElement | GaugeElement
export type ElementType = SceneElement['type']

/** Over the text of its channel, or instead of the process radar when nobody is there. */
export const SCENE_PLACES = ['terminal', 'idle'] as const
export type ScenePlace = (typeof SCENE_PLACES)[number]

export interface Scene {
  readonly id: string
  readonly place: ScenePlace
  /** Null for the whole screen. */
  readonly area: SceneArea | null
  /** Own units, fitted into the middle of the area with one scale for both axes; null counts columns and rows. */
  readonly view: Position | null
  /** Hides the text of the terminal under the area. */
  readonly opaque: boolean
  /** Later ones stand in front. */
  readonly elements: readonly SceneElement[]
}

/** Changes a scene that is shown: elements come in or replace those with the same id, in place. */
export interface SceneUpdate {
  readonly id: string
  readonly set: readonly SceneElement[]
  /** New values for charts, oldest first. */
  readonly push: readonly { readonly id: string; readonly values: readonly number[] }[]
  readonly remove: readonly string[]
}
