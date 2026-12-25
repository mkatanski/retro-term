import type {
  ChartElement, GaugeElement, PolygonElement, Position, RectElement, Scene, SceneElement, SceneUpdate, SonarEcho, SonarElement, TextElement,
} from '@shared/api'

/** What a program could show, for the lab. */
export interface DemoPage {
  readonly scenes: readonly Scene[]
  /** What the program changes in the `step` seconds before `t`. */
  updatesAt(t: number, step: number): readonly SceneUpdate[]
}

const DRAWN = { blink: 0, light: 1, width: 1.5, spin: 0 } as const

const text = (id: string, at: Position, words: string, more: Partial<TextElement> = {}): TextElement =>
  ({ type: 'text', id, blink: 0, at, text: words, align: 'left', tone: 'normal', ...more })
const rect = (id: string, at: Position, size: Position, more: Partial<RectElement> = {}): RectElement => ({ type: 'rect', id, ...DRAWN, fill: 0, at, size, ...more })
const chart = (id: string, at: Position, size: Position, more: Partial<ChartElement> = {}): ChartElement =>
  ({ type: 'chart', id, ...DRAWN, at, size, kind: 'line', values: [], capacity: 40, min: 0, max: 100, grid: [1, 3], ...more })
const gauge = (id: string, center: Position, radius: number, label: string, value: number, more: Partial<GaugeElement> = {}): GaugeElement =>
  ({ type: 'gauge', id, ...DRAWN, center, radius, value, min: 0, max: 100, ticks: 5, label, ...more })
const scene = (id: string, elements: readonly SceneElement[], more: Partial<Scene> = {}): Scene =>
  ({ id, place: 'terminal', area: null, view: null, opaque: false, elements, ...more })
const change = (id: string, more: Partial<SceneUpdate>): SceneUpdate => ({ id, set: [], push: [], remove: [], ...more })

/** Always the same, and it looks like something that is measured. */
const wave = (index: number, phase = 0): number =>
  50 + 24 * Math.sin(index * 0.31 + phase) + 13 * Math.sin(index * 0.83 + phase * 2) + 8 * Math.sin(index * 2.17 + phase)
const waves = (count: number, phase = 0): number[] => Array.from({ length: count }, (_, index) => wave(index - count, phase))
/** Whether something that happens every `period` seconds did so in the last step. */
const ticks = (t: number, step: number, period: number): boolean => Math.floor(t / period) > Math.floor((t - step) / period)

const CONTACTS: readonly SonarEcho[] = [
  { id: 'light', bearing: 38, distance: 0.72, size: 0.8, light: 0.8, label: 'LIGHTSHIP 2' },
  { id: 'relay', bearing: 121, distance: 0.45, size: 0.4, light: 0.6, label: 'RELAY 14' },
  { id: 'node', bearing: 214, distance: 0.6, size: 0.6, light: 0.7, label: 'NODE 4312' },
  { id: 'home', bearing: 300, distance: 0.28, size: 0.3, light: 0.6, label: '' },
  ...Array.from({ length: 14 }, (_, index) => ({
    id: `dust${index}`, bearing: (index * 137.5) % 360, distance: 0.2 + 0.75 * ((index * 0.618) % 1), size: 0.1, light: 0.35, label: '',
  })),
]
const sonar = (id: string, center: Position, radius: number, more: Partial<SonarElement> = {}): SonarElement => ({
  type: 'sonar', id, blink: 0, center, radius, sweep: 5, scale: true,
  rings: [{ at: 0.33, label: '1' }, { at: 0.66, label: '2' }, { at: 1, label: '3' }], echoes: CONTACTS, ...more,
})

const COLS = 28
/** A game: its instruments stand at the right, over the text of the terminal. The scope has a scene of its own, so that its labels stay in the frame. */
const CONSOLE: DemoPage = {
  scenes: [
    scene('console', [
      rect('frame', [0.5, 0.5], [COLS - 1, 18], { light: 0.45 }),
      text('title', [COLS / 2, 0], ' TRACE ', { align: 'center', tone: 'inverse' }),
      gauge('heat', [7.5, 13.1], 2, 'HEAT', 35),
      gauge('link', [COLS - 7.5, 13.1], 2, 'LINK', 80),
      chart('traffic', [2, 15.5], [COLS - 4, 2.5], { kind: 'area', values: waves(40), grid: [0, 3] }),
    ], { area: { col: -COLS, row: 0, cols: COLS, rows: 19 }, opaque: true }),
    scene('scope', [
      sonar('sonar', [COLS / 2 - 1, 4.75], 4.2, { rings: [{ at: 0.5, label: '' }, { at: 1, label: '' }] }),
    ], { area: { col: 1 - COLS, row: 1, cols: COLS - 2, rows: 10 } }),
    scene('alarm', [
      text('words', [0, 0], ' STRANGER ON YOUR CHANNEL ', { tone: 'inverse', blink: 2 }),
      text('left', [27, 0], '00:41', { tone: 'bright' }),
    ], { area: { col: 1, row: -1, cols: 34, rows: 1 }, opaque: true }),
  ],
  updatesAt(t, step) {
    const push = ticks(t, step, 0.5) ? [{ id: 'traffic', values: [wave(Math.floor(t * 2))] }] : []
    const set = ticks(t, step, 2) ? [gauge('heat', [7.5, 13.1], 2, 'HEAT', 35 + 8 * t), gauge('link', [COLS - 7.5, 13.1], 2, 'LINK', 80 - 6 * t)] : []
    return [change('console', { push, set })]
  },
}

const star = (cx: number, cy: number, radius: number): readonly Position[] => Array.from({ length: 10 }, (_, index) => {
  const [angle, reach] = [(index * Math.PI) / 5, index % 2 === 0 ? radius : radius * 0.42]
  return [cx + reach * Math.sin(angle), cy - reach * Math.cos(angle)]
})
const polygon = (id: string, points: readonly Position[], more: Partial<PolygonElement> = {}): PolygonElement =>
  ({ type: 'polygon', id, ...DRAWN, fill: 0, points, ...more })
const caption = (id: string, x: number, y: number): TextElement => text(id, [x, y], id, { align: 'center', tone: 'dim' })

/** Every element that is not a widget, in units of its own. */
const SHAPES: DemoPage = {
  scenes: [scene('shapes', [
    { type: 'line', id: 'line', ...DRAWN, points: [[20, 90], [50, 40], [75, 75], [100, 25], [130, 60]] },
    caption('line', 75, 128),
    polygon('polygon', star(215, 65, 45), { fill: 0.45 }), caption('polygon', 215, 128),
    rect('rect', [300, 30], [90, 65], { fill: 0.3 }), caption('rect', 345, 128),
    { type: 'circle', id: 'circle', ...DRAWN, fill: 0.6, center: [475, 63], radius: 38 }, caption('circle', 475, 128),
    { type: 'arc', id: 'arc', ...DRAWN, width: 4, center: [75, 225], radius: 45, from: -120, to: 120 }, caption('arc', 75, 295),
    ...[1, 2, 3, 5, 8, 12].map((width, index) => ({ type: 'dot' as const, id: `dot${width}`, ...DRAWN, width, at: [170 + index * 17, 225] as const })),
    caption('dot', 215, 295),
    rect('turned', [305, 190], [80, 60], { spin: 45, light: 0.8 }), rect('back', [325, 205], [40, 30], { spin: -90, fill: 1, light: 1.6 }), caption('spin', 345, 295),
    ...[0.2, 0.5, 1, 1.5, 2].map((light, index) => ({ type: 'line' as const, id: `light${light}`, ...DRAWN, light, width: 3, points: [[430, 195 + index * 15], [520, 195 + index * 15]] as const })),
    caption('light', 475, 295),
  ], { view: [550, 320], opaque: true })],
  updatesAt: () => [],
}

const WIDGETS: DemoPage = {
  scenes: [scene('widgets', [
    sonar('sonar', [150, 160], 120),
    chart('line', [330, 20], [250, 75], { grid: [3, 4], values: waves(40) }),
    chart('area', [330, 115], [250, 75], { kind: 'area', values: waves(40, 1), min: null, max: null }),
    chart('bars', [330, 210], [250, 75], { kind: 'bars', capacity: 20, values: waves(20, 2), grid: [1, 0] }),
    gauge('speed', [670, 85], 55, 'SPEED', 20, { ticks: 8 }), gauge('rest', [670, 225], 55, 'PRESSURE', 62),
  ], { view: [750, 320], opaque: true })],
  updatesAt(t, step) {
    if (!ticks(t, step, 0.4)) return []
    const index = Math.floor(t / 0.4)
    const push = [{ id: 'line', values: [wave(index)] }, { id: 'area', values: [wave(index, 1)] }, { id: 'bars', values: [wave(index, 2)] }]
    return [change('widgets', { push, set: ticks(t, step, 2) ? [gauge('speed', [670, 85], 55, 'SPEED', 20 + 10 * t, { ticks: 8 })] : [] })]
  },
}

const TONES: DemoPage = {
  scenes: [scene('tones', [
    ...(['dim', 'normal', 'bright', 'inverse'] as const).map((tone, index) => text(tone, [2, 1 + index * 2], `${tone} żółć 日本 e\u0301`, { tone })),
    ...(['left', 'center', 'right'] as const).map((align, index) => text(align, [40, 1 + index], align, { align })),
    { type: 'line', id: 'mark', ...DRAWN, light: 0.4, points: [[40.5, 0], [40.5, 5]] },
    sonar('small', [40, 11], 5, { rings: [{ at: 1, label: '' }] }),
  ], { opaque: true })],
  updatesAt: () => [],
}

export const DEMO_PAGES: Readonly<Record<string, DemoPage>> = { console: CONSOLE, shapes: SHAPES, widgets: WIDGETS, tones: TONES }
