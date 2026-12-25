import { API_LIMITS, type Position, type Scene, type SceneElement } from '@shared/api'

const DRAWN = { blink: 0, light: 1, width: 1.5, spin: 20 } as const
/** Units of these scenes. */
const [WIDTH, HEIGHT] = [1000, 560]
const { elements: ELEMENTS, points: POINTS, echoes: ECHOES, values: VALUES } = API_LIMITS

const list = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index))
/** Spread evenly, and always the same. */
const spot = (index: number): Position => [40 + ((index * 0.618034) % 1) * (WIDTH - 80), 40 + ((index * 0.754878) % 1) * (HEIGHT - 80)]
const around = ([x, y]: Position, index: number, count: number, radius: number): Position =>
  [x + radius * Math.sin((index * 2 * Math.PI) / count), y - radius * Math.cos((index * 2 * Math.PI) / count)]
const values = (count: number, phase: number): number[] => list(count, (index) => Math.sin(index * 0.05 + phase) + 0.4 * Math.sin(index * 0.9))

const sonar = (id: string, center: Position, radius: number, echoes: number): SceneElement => ({
  type: 'sonar', id, blink: 0, center, radius, sweep: 5, scale: true, rings: [{ at: 0.5, label: '5' }, { at: 1, label: '10' }],
  echoes: list(echoes, (index) => ({
    id: `e${index}`, bearing: (index * 137.5) % 360, distance: (index * 0.618) % 1, size: (index % 10) / 10, light: 0.7, label: index < 40 ? `NODE ${index}` : '',
  })),
})
const chart = (id: string, at: Position, size: Position, kind: 'line' | 'bars' | 'area', phase: number): SceneElement =>
  ({ type: 'chart', id, ...DRAWN, spin: 0, at, size, kind, values: values(VALUES, phase), capacity: VALUES, min: null, max: null, grid: [3, 3] })
const text = (id: string, at: Position, length: number): SceneElement =>
  ({ type: 'text', id, blink: 0, at, text: 'ABCDEFGH '.repeat(30).slice(0, length), align: 'left', tone: 'normal' })
const gauge = (id: string, center: Position, radius: number): SceneElement =>
  ({ type: 'gauge', id, ...DRAWN, spin: 0, center, radius, value: 0.4, min: 0, max: 1, ticks: 10, label: 'LOAD' })
const circle = (id: string, center: Position, radius: number, fill: number): SceneElement => ({ type: 'circle', id, ...DRAWN, fill, center, radius })
const polygon = (id: string, middle: Position, corners: number, radius: number, fill: number): SceneElement =>
  ({ type: 'polygon', id, ...DRAWN, fill, points: list(corners, (index) => around(middle, index, corners, radius)) })

const scene = (elements: readonly SceneElement[]): Scene => ({ id: 'full', place: 'terminal', area: null, view: [WIDTH, HEIGHT], opaque: false, elements })

/** As large as programs may make them (API_LIMITS), each heavy in another way. */
export const FULL_SCENES: Readonly<Record<string, Scene>> = {
  // Every limit at once: elements, points, echoes and values.
  everything: scene([
    sonar('sonar', [280, 280], 250, ECHOES),
    ...list(4, (index) => chart(`chart${index}`, [560, 20 + index * 130], [250, 110], index % 2 === 0 ? 'line' : 'area', index)),
    ...list(4, (index) => gauge(`gauge${index}`, [900, 85 + index * 130], 55)),
    ...list(100, (index) => text(`text${index}`, spot(index), 20)),
    ...list(256, (index) => polygon(`polygon${index}`, spot(index), POINTS / 256, 12, index % 4 === 0 ? 0.4 : 0)),
    ...list(ELEMENTS - 365, (index) => circle(`circle${index}`, spot(index + 300), 10, index % 4 === 0 ? 0.4 : 0)),
  ]),
  polygons: scene(list(ELEMENTS, (index) => polygon(`p${index}`, spot(index), POINTS / ELEMENTS, 30, 0.3))),
  circles: scene(list(ELEMENTS, (index) => circle(`c${index}`, spot(index), 60, 0.5))),
  sonars: scene(list(ELEMENTS, (index) => sonar(`s${index}`, spot(index), 60, 4))),
  charts: scene(list(16, (index) => chart(`c${index}`, [10 + (index % 4) * 245, 10 + Math.floor(index / 4) * 135], [235, 125], (['line', 'area', 'bars'] as const)[index % 3] ?? 'line', index))),
  texts: scene(list(ELEMENTS, (index) => text(`t${index}`, [0, (index * 23) % HEIGHT], API_LIMITS.text))),
}
