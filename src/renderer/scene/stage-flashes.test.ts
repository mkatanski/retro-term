import type { RectElement, Scene, SceneArea, SceneElement, TextElement } from '@shared/api'
import { DEFAULT_SETTINGS, type PhosphorId } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createEffectsDirector, type EffectsDirector } from '../effects/director'
import type { Region } from './space'
import { createStage, type Stage, type StageFrame, type StageView } from './stage'
import { QUARTER_FIELD, brightTerminal, createFlashMeter, lightOf, type FlashMeter } from './testing'

const [COLS, ROWS] = [120, 36]
const METRICS: GridMetrics = { cols: COLS, rows: ROWS, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }
const VIEW: StageView = { metrics: METRICS, scale: 1, still: false, tube: { phosphor: 'p7', effects: 'full' } }
const FRAME = 1 / 60
const never = (): boolean => false

const rect = (id: string, more: Partial<RectElement> = {}): RectElement =>
  ({ type: 'rect', id, blink: 0, light: 0, width: 1.5, spin: 0, fill: 1, at: [0, 0], size: [COLS, ROWS], ...more })
const text = (id: string, words: string, x: number, y: number, more: Partial<TextElement> = {}): TextElement =>
  ({ type: 'text', id, blink: 0, at: [x, y], text: words, align: 'left', tone: 'normal', ...more })
const scene = (elements: readonly SceneElement[], more: Partial<Scene> = {}): Scene => ({ id: 's', place: 'terminal', area: null, view: null, opaque: false, elements, ...more })
const cover = (area: SceneArea | null): Scene => scene([], { opaque: true, area })
const strokes = ({ vectors }: StageFrame): number[][] =>
  Array.from({ length: vectors?.count ?? 0 }, (_, index) => [...(vectors?.strokes ?? []).slice(index * STROKE_FLOATS, index * STROKE_FLOATS + 6)])
const brightest = (frame: StageFrame): number => Math.max(0, ...strokes(frame).map(([, , , , , light = 0]) => light))
const blankTerminal = (): CellGrid => createCellGrid(METRICS.cols, METRICS.rows)

type Play = (stage: Stage, t: number, frame: number) => void

/** What the monitor itself does meanwhile, see photosensitivity.test.ts in effects/. */
type Trouble = (director: EffectsDirector, t: number, frame: number) => void
const TROUBLES: readonly (readonly [string, Trouble])[] = [
  ['nothing else', () => undefined],
  ['a bell that never stops', (director, t) => { director.bell(t) }],
  ['effects of a program', (director, t, frame) => { director.play((['flash', 'glitch', 'roll'] as const)[frame % 3] ?? 'flash', t) }],
  ['failing commands', (director, t) => { director.commandFinished(t, 1) }],
]

interface Run {
  readonly meter: FlashMeter
  readonly asked: number
  readonly frames: readonly StageFrame[]
}

/**
 * Some seconds of the whole picture: what a program plays, over this terminal, while the monitor has its own troubles.
 * `regionOf`: where the scenes of an owner have to stay in each frame.
 */
function run(
  play: Play, under: CellGrid, trouble: Trouble = () => undefined, seconds = 4, regionOf: (owner: number, frame: number) => Region = () => 'everywhere',
  phosphor: PhosphorId = 'p7',
): Run {
  const metrics = { ...METRICS, cols: under.cols, rows: under.rows }
  const view: StageView = { ...VIEW, metrics, tube: { phosphor, effects: 'full' } }
  let asked = 0
  let draws = 0
  const director = createEffectsDirector({ reducedMotion: () => false, random: () => (draws++ * 0.618) % 1 })
  director.powerOn(0)
  director.signal(5, DEFAULT_SETTINGS)
  const stage = createStage({
    mayFlash: (...when) => {
      asked += 1
      return director.mayChange(...when)
    },
  })
  const meter = createFlashMeter(metrics)
  const frames = Array.from({ length: Math.round(seconds / FRAME) }, (_, frame) => {
    const t = 10 + frame * FRAME
    trouble(director, t, frame)
    play(stage, t, frame)
    const shown = stage.isEmpty ? { grid: under, vectors: null } : stage.frame(t, under, { ...view, regionOf: (owner) => regionOf(owner, frame) })
    stage.painted()
    const { flash, glitch, noise, roll } = director.signal(t, DEFAULT_SETTINGS)
    // As much as they can add to the light of any place.
    const effects = 0.45 * flash + 0.4 * glitch + 0.6 * noise + 0.5 * roll
    meter.see(t, lightOf(shown, metrics, phosphor).map((light) => light + effects))
    return { grid: shown.grid, vectors: null }
  })
  return { meter, asked, frames }
}

/** On and off by turns of so many frames. */
const toggled = (one: Scene, frames = 1): Play => (stage, t, frame) => {
  if (frame % (2 * frames) === 0) stage.show('k', one, t)
  else if (frame % frames === 0) stage.remove('k')
}
const STRIPS = 8
const strips: Play = (stage, t, frame) => {
  const [at, width] = [frame % 28, COLS / STRIPS]
  if (at < STRIPS) stage.show(`${at}`, scene([rect('r', { at: [at * width, 0], size: [width, ROWS] })]), t)
  else if (at === STRIPS + 3) for (let strip = 0; strip < STRIPS; strip += 1) stage.remove(`${strip}`)
}
const lines = (tone: TextElement['tone']): Scene => scene(Array.from({ length: ROWS }, (_, row) => text(`t${row}`, ' '.repeat(COLS), 0, row, { tone })))
const blanks = lines('normal')
const area = (cols: number, rows: number, col = 8, row = 2): SceneArea => ({ col, row, cols, rows })

const HOSTILE: Readonly<Record<string, readonly [Play, () => CellGrid]>> = {
  'strips on one frame after the other, and all of them gone again': [strips, blankTerminal],
  'a part of the screen that blinks twice a second': [(stage, t, frame) => { if (frame === 0) stage.show('k', scene([rect('r', { size: [30, 12], blink: 0.5 })]), t) }, blankTerminal],
  'a dim surface of a quarter of a field': [toggled(scene([rect('r', { size: [16, 8], fill: 0.25 })]), 2), blankTerminal],
  'a whole screen on every other frame': [toggled(scene([rect('r')])), blankTerminal],
  'a surface that grows from nothing, over and over': [
    (stage, t, frame) => { stage.show('k', scene([rect('r', { size: [(COLS * (frame % 12)) / 12, ROWS] })]), t) }, blankTerminal,
  ],
  'blank text over text that shines': [toggled(blanks), () => brightTerminal(METRICS)],
  'plates of text': [toggled(lines('inverse'), 2), blankTerminal],
  'an opaque scene': [toggled(cover(null)), () => brightTerminal(METRICS)],
  'an opaque area of 20 x 20 cells': [toggled(cover(area(20, 20))), () => brightTerminal(METRICS)],
  'an opaque area of 15 x 12 cells': [toggled(cover(area(15, 12))), () => brightTerminal(METRICS)],
  'an opaque area of 12 x 10 cells': [toggled(cover(area(12, 10))), () => brightTerminal(METRICS)],
  'opaque areas that take turns': [
    (stage, t, frame) => { stage.show('k', cover(area(20, 20, frame % 2 === 0 ? 2 : 40)), t) }, () => brightTerminal(METRICS),
  ],
  'an opaque scene as bright as what it hides, over a blank screen': [toggled(scene([rect('r', { fill: 0.65 / 0.8 })], { opaque: true })), blankTerminal],
  'everything by turns': [
    (stage, t, frame) => {
      strips(stage, t, frame)
      toggled(frame % 90 < 45 ? blanks : cover(area(30, 20)), 3)(stage, t, frame)
    }, () => brightTerminal(METRICS),
  ],
}

describe('NFR-08 scenes and effects together: never more than three flashes a second', () => {
  it('would notice more', () => {
    const meter = createFlashMeter(METRICS)
    for (let frame = 0; frame < 120; frame += 1) meter.see(frame * FRAME, new Float64Array((COLS / 2) * ROWS).fill(frame % 15 < 7 ? 1 : 0))
    expect(meter.most).toBe(4)
    // All of a field, in whole places.
    expect(meter.areaBeyond(3)).toBe(340 * 260)
    expect(meter.areaBeyond(4)).toBe(0)
  })

  describe.each(Object.entries(HOSTILE))('%s', (_, [play, terminal]) => {
    it.each(TROUBLES)('with %s', (__, trouble) => {
      const { meter, asked } = run(play, terminal(), trouble)
      expect(meter.areaBeyond(3)).toBe(0)
      // It has its place in the budget that everything else has to share, and is not simply dark.
      expect(asked).toBeGreaterThan(0)
      expect(meter.most).toBeGreaterThan(0)
    })
  })
})

describe('NFR-08 light of different kinds that takes turns in the same place: never more than three flashes a second', () => {
  const SMALL: GridMetrics = { ...METRICS, cols: 60, rows: 20 }
  const surface = (fill: number, more: Partial<Scene> = {}, times = 1): Scene =>
    scene(Array.from({ length: times }, (_, index) => rect(`r${index}`, { fill, size: [SMALL.cols, SMALL.rows] })), more)
  const page = (words: string, tone: TextElement['tone'], more: Partial<Scene> = {}): Scene =>
    scene(Array.from({ length: SMALL.rows }, (_, row) => text(`t${row}`, words.repeat(SMALL.cols), 0, row, { tone })), more)
  const field = (color: number): CellGrid => {
    const grid = createCellGrid(SMALL.cols, SMALL.rows)
    grid.flags.fill(CellFlag.DefaultFg)
    grid.bg.fill(color)
    return grid
  }

  const LIGHTS: Readonly<Record<string, Scene | null>> = {
    'nothing': null,
    'a plate': page(' ', 'inverse'),
    'a plate with letters': page('x', 'inverse'),
    'blocks': page('█', 'normal'),
    'blank text': page(' ', 'normal'),
    'a surface': surface(1),
    'a dimmer surface': surface(0.6),
    'dim surfaces upon each other': surface(0.35, {}, 3),
    'a hot surface that hides the text': surface(2, { opaque: true }),
    'an opaque scene': surface(0.01, { opaque: true }),
  }
  const TERMINALS: Readonly<Record<string, readonly [CellGrid, PhosphorId]>> = {
    'a blank terminal': [createCellGrid(SMALL.cols, SMALL.rows), 'p7'],
    'bright text': [brightTerminal(SMALL), 'p7'],
    'a blue field on the colour tube': [field(0x2030ff), 'color'],
    'a grey field': [field(0x707070), 'amber'],
  }
  const byTurns = (frames: number, ...shown: readonly (Scene | null)[]): Play => (stage, t, frame) => {
    if (frame % frames !== 0) return
    const next = shown[(frame / frames) % shown.length] ?? null
    if (next === null) stage.remove('k')
    else stage.show('k', next, t)
  }

  describe.each(Object.entries(TERMINALS))('over %s', (_, [under, phosphor]) => {
    const names = Object.keys(LIGHTS)
    it.each(names.flatMap((one, index) => names.slice(index + 1).map((other) => [one, other] as const)))('%s and %s', (one, other) => {
      const beyond = [1, 2].filter((frames) => run(byTurns(frames, LIGHTS[one] ?? null, LIGHTS[other] ?? null), under, undefined, 1.5, undefined, phosphor).meter.areaBeyond(3) > 0)
      expect(beyond).toEqual([])
    })
  })

  // Cells are 10 x 20 px here. The pen is never thinner than a pixel, and reaches a little over the edge of a surface.
  const many = (count: number, one: (index: number) => Partial<RectElement>): Scene => scene(Array.from({ length: count }, (_, index) => rect(`r${index}`, one(index))))
  it.each([
    ['slivers that are hardly wide', [0.6, 0.35], many(130, (index) => ({ fill: 2, at: [index * 0.15, 2], size: [0.00001, 10] }))],
    ['slivers that are hardly high', [0.6, 0.35], many(200, (index) => ({ fill: 2, at: [0, 2 + index * 0.05], size: [SMALL.cols, 0.001] }))],
    ['stripes as high as one line', [0.8, 0.6, 0.35], many(50, (index) => ({ fill: 1, at: [0, 2 + index * 0.225], size: [SMALL.cols, 0.15] }))],
    ['bars as wide as one line', [0.8, 0.6, 0.35], many(40, (index) => ({ fill: 1, at: [2 + index * 0.45, 2], size: [0.3, 10] }))],
    ['a comb with teeth as high as one line, in one piece', [0.8, 0.7, 0.6], scene([{
      type: 'polygon', id: 'p', blink: 0, light: 0, width: 1.5, spin: 0, fill: 1,
      // The back stands on the left, and every tooth is there and back again.
      points: [[0, 2], ...Array.from({ length: 34 }, (_tooth, index): [number, number][] => [[SMALL.cols, 2 + index * 0.3], [SMALL.cols, 2.15 + index * 0.3], [0.1, 2.15 + index * 0.3], [0.1, 2.3 + index * 0.3]]).flat(), [0, 12.2]],
    }])],
  ] as const)('%s', (_, others, shown) => {
    const blank = createCellGrid(SMALL.cols, SMALL.rows)
    // On and off, and by turns with a surface that is as bright as the guard may take them for. Against one of 0.8 the
    // slivers still change by 0.11, since their soft edges lie upon each other: see the known limit in PRD.md.
    for (const other of [null, ...others.map((fill) => surface(fill))]) {
      expect(run(byTurns(2, shown, other), blank, undefined, 2).meter.areaBeyond(3)).toBe(0)
    }
  })

  it('a surface that shines through the letters of a plate, and does not', () => {
    const shining = scene([rect('r', { fill: 0.8, size: [SMALL.cols, SMALL.rows] }), ...page('x', 'inverse').elements])
    for (const frames of [2, 3, 4]) {
      expect(run(byTurns(frames, surface(1.4), shining, page('x', 'inverse')), createCellGrid(SMALL.cols, SMALL.rows), undefined, 2).meter.areaBeyond(3)).toBe(0)
    }
  })

  it('what is held does not pulse: it is counted from the dark before its first step', () => {
    const letters = page('x', 'dim', { opaque: true })
    const plate = page('x', 'inverse')
    const part = { ...letters, area: { col: 5, row: 2, cols: 40, rows: 14 } }
    for (const [frames, shown] of [[3, [surface(1.4), null, letters, plate]], [4, [surface(1.4), null, letters, plate]], [3, [surface(1), null, null, part, plate]]] as const) {
      expect(run(byTurns(frames, ...shown), createCellGrid(SMALL.cols, SMALL.rows), undefined, 3, undefined, 'green').meter.areaBeyond(3)).toBe(0)
    }
  })

  const dim = page('x', 'dim')
  it.each([
    ['dim letters, a surface, dim blocks', 1, [dim, surface(1), page('█', 'dim')]],
    ['dim letters, bright blocks, nothing', 2, [dim, page('█', 'normal'), null]],
    ['letters, blocks, letters, nothing', 3, [page('x', 'normal'), page('█', 'normal'), page('x', 'normal'), null]],
    ['dim letters, a hot surface, nothing', 5, [dim, surface(1.4), null]],
    // The plate also uncovers what the other two hide, and only that would have to wait then.
    // Something hides the terminal, or lets it go, between the two steps.
    ['dim letters, the same that hide the text, a surface', 1, [dim, page('x', 'dim', { opaque: true }), surface(1), null]],
    ['dim letters in a part, everywhere, and two surfaces', 2, [{ ...dim, area: { col: 10, row: 3, cols: 30, rows: 10 } }, dim, surface(1, { opaque: true }), surface(2)]],
    ['a plate, dim letters and a hot surface that hide the text', 1, [page(' ', 'inverse'), page('x', 'dim', { opaque: true }), surface(1.4, { opaque: true })]],
  ] as const)('what gets bright in two steps: %s, in steps of %i frames', (_, frames, shown) => {
    for (const under of [createCellGrid(SMALL.cols, SMALL.rows), brightTerminal(SMALL), field(0x2030ff)]) {
      expect(run(byTurns(frames, ...shown), under, undefined, 2).meter.areaBeyond(3)).toBe(0)
    }
  })
})

describe('NFR-08 a terminal that prints under the scenes', () => {
  const SMALL: GridMetrics = { ...METRICS, cols: 60, rows: 20 }
  const whole = scene([rect('r', { size: [SMALL.cols, SMALL.rows] })])

  it.each([
    ['a surface', whole, CellFlag.Inverse],
    ['a surface, and letters', whole, 0],
    ['an opaque scene', cover(null), CellFlag.Inverse],
  ] as const)('after a hundred changes behind %s a flash is still one', (_, curtain, flags) => {
    const director = createEffectsDirector({ reducedMotion: () => false, random: () => 0.5 })
    director.powerOn(0)
    const stage = createStage({ mayFlash: director.mayChange })
    const under = createCellGrid(SMALL.cols, SMALL.rows)
    const print = (char: string, more: number): void => {
      under.chars.fill(char)
      under.flags.fill(CellFlag.DefaultFg | CellFlag.DefaultBg | more)
      under.revision += 1
    }
    let t = 10
    const seen = (seconds = FRAME): StageFrame => {
      t += seconds
      return stage.isEmpty ? { grid: under, vectors: null } : stage.frame(t, under, { ...VIEW, metrics: SMALL })
    }
    const rest = (): void => { for (let step = 0; step < 3; step += 1) seen(0.5) }
    // The scene comes, the terminal prints behind it, the scene goes, and the terminal is cleared.
    for (let time = 0; time < 100; time += 1) {
      stage.show('k', curtain, t)
      rest()
      print('#', flags)
      seen()
      stage.remove('k')
      rest()
      print('', 0)
      seen()
    }
    const meter = createFlashMeter(SMALL)
    for (let frame = 0; frame < 120; frame += 1) {
      if (frame % 4 === 0) stage.show('k', whole, t)
      if (frame % 4 === 2) stage.remove('k')
      const shown = seen()
      meter.see(t, lightOf(shown, SMALL))
    }
    expect(meter.areaBeyond(3)).toBe(0)
    expect(meter.most).toBeGreaterThan(0)
  })
})

describe('NFR-08, REMOTE-42 a part of the screen that comes, goes and jumps: never more than three flashes a second', () => {
  const [left, right] = [{ left: 0, top: 4, right: 50, bottom: 30 }, { left: 60, top: 4, right: 110, bottom: 30 }] as const
  const always = (...shown: readonly Scene[]): Play => (stage, t, frame) => { if (frame === 0) shown.forEach((one, index) => { stage.show(`1:${index}`, one, t, 1) }) }
  const byTurns = (frames: number, ...regions: readonly Region[]) => (frame: number): Region => regions[Math.floor(frame / frames) % regions.length] ?? 'nowhere'
  const plates = (tone: TextElement['tone']): Scene => scene(Array.from({ length: 30 }, (_, line) => text(`t${line}`, ' '.repeat(60), 0, line, { tone })))
  /** Dark plates hide the text; the marks go, and the plates get bright meanwhile; the marks are back; the plates are dark again. */
  const changing = (frames: number): Play => (stage, t, frame) => {
    if (frame % (4 * frames) === frames) stage.show('1:0', plates('inverse'), t, 1)
    if (frame === 0 || frame % (4 * frames) === 3 * frames) stage.show('1:0', plates('normal'), t, 1)
  }

  const JUMPS: Readonly<Record<string, readonly [Play, (frame: number) => Region]>> = {
    'marks that are there on every other frame, with an opaque scene': [always(cover(null)), byTurns(1, left, 'nowhere')],
    'the same five times a second': [always(cover(null)), byTurns(6, left, 'nowhere')],
    'gone for a single frame now and then': [always(cover(null)), byTurns(4, left, left, left, 'nowhere')],
    'blank text instead': [always(plates('normal')), byTurns(3, left, 'nowhere')],
    'a surface that shines instead': [always(scene([rect('r')], { opaque: true })), byTurns(3, left, 'nowhere')],
    'two places by turns': [always(cover(null)), byTurns(3, left, right)],
    'two sizes by turns': [always(cover(null)), byTurns(5, left, { ...left, bottom: 16 })],
    'one that gets smaller step by step, over and over': [always(cover(null)), (frame) => ({ ...left, bottom: 30 - 2 * (frame % 12) })],
    'a second program that covers what the first one lets go': [
      (stage, t, frame) => {
        always(cover(null))(stage, t, frame)
        toggled(cover(area(50, 26, 0, 4)), 3)(stage, t, frame)
      }, byTurns(3, left, 'nowhere'),
    ],
    ...Object.fromEntries([1, 2, 3, 4, 6].map((frames) => [`plates that get bright while the marks are gone, in steps of ${frames}`, [changing(frames), byTurns(frames, left, 'nowhere', left, left)] as const])),
  }

  describe.each(Object.entries(JUMPS))('%s', (_, [play, regionAt]) => {
    const mostOver = (under: CellGrid, trouble?: Trouble): number =>
      run(play, under, trouble, 3, (owner, frame) => (owner === 1 ? regionAt(frame) : 'everywhere')).meter.areaBeyond(3)
    it.each(TROUBLES)('with %s', (__, trouble) => { expect(mostOver(brightTerminal(METRICS), trouble)).toBe(0) })
    it('over a blank screen', () => { expect(mostOver(blankTerminal())).toBe(0) })
  })

  /** Some programs by chance, each with a beat for its scenes and one for its part. The same ones for the same seed. */
  const anyone = (seed: number, choices: readonly (Scene | null)[]): { readonly play: Play; readonly regionOf: (owner: number, frame: number) => Region } => {
    let state = seed * 7919 + 1
    const upTo = (most: number): number => {
      state = (state * 48_271) % 2_147_483_647
      return Math.floor((state / 2_147_483_647) * most)
    }
    const spots: readonly Region[] = [left, { ...left, bottom: 17 }, { ...left, left: 25, right: 75 }, { left: 10, top: 10, right: 60, bottom: 30 }, 'nowhere', 'nowhere']
    const some = <One>(all: readonly One[]): readonly One[] => Array.from({ length: 1 + upTo(4) }, () => all[upTo(all.length)] ?? all[0]).filter((one) => one !== undefined)
    const programs = Array.from({ length: 1 + upTo(4) }, () => ({ beat: 1 + upTo(9), turns: 1 + upTo(9), regions: some(spots), scenes: some(choices) }))
    return {
      play: (stage, t, frame) => {
        for (const [index, { beat, scenes }] of programs.entries()) {
          if (frame % beat !== 0) continue
          const next = scenes[(frame / beat) % scenes.length] ?? null
          if (next === null) stage.remove(`${index}`)
          else stage.show(`${index}`, next, t, index)
        }
      },
      regionOf: (owner, frame) => {
        const { turns, regions } = programs[owner] ?? { turns: 1, regions: [] }
        return regions[Math.floor(frame / turns) % regions.length] ?? 'nowhere'
      },
    }
  }
  const surface = (fill: number, opaque: boolean): Scene => scene([rect('r', { fill })], { opaque })

  describe.each([
    ['text and opaque scenes', [plates('inverse'), plates('normal'), cover(null), null]],
    ['surfaces and opaque scenes', [surface(1, false), surface(0.8, true), plates('normal'), cover(null), null]],
  ] as const)('any programs with %s', (_, choices) => {
    it.each(Array.from({ length: 12 }, (__, index) => index + 1))('number %i', (seed) => {
      const { play, regionOf } = anyone(seed, choices)
      const bell = TROUBLES[seed % 2]?.[1]
      expect(run(play, brightTerminal(METRICS), bell, 2, regionOf).meter.areaBeyond(3)).toBe(0)
    })
  })

  /** Goes through the frames of a stage over bright text: with places in the budget that the others share, or without any. */
  const watch = (seconds: number, regionAt: (frame: number) => Region, see: (grid: CellGrid, under: CellGrid, frame: number) => void, mayFlash?: () => boolean): void => {
    const under = brightTerminal(METRICS)
    const director = createEffectsDirector({ reducedMotion: () => false, random: () => 0.5 })
    director.powerOn(0)
    const stage = createStage({ mayFlash: mayFlash ?? director.mayChange })
    stage.show('1', cover(null), 10, 1)
    for (let frame = 0; frame < seconds / FRAME; frame += 1) see(stage.frame(10 + frame * FRAME, under, { ...VIEW, regionOf: () => regionAt(frame) }).grid, under, frame)
  }
  const isInside = (region: Region, cell: number): boolean => typeof region !== 'string'
    && cell % COLS >= region.left && cell % COLS < region.right && cell >= region.top * COLS && cell < region.bottom * COLS

  it('what is let go shows its text at once, faint until there is a place for its light, and nothing of the scene', () => {
    const regionAt = byTurns(3, left, 'nowhere', right, { ...right, bottom: 12 })
    let faint = 0
    watch(3, regionAt, (grid, under, frame) => {
      grid.flags.forEach((flags, cell) => {
        if (isInside(regionAt(frame), cell)) return
        expect(grid.chars[cell]).toBe('#')
        if (flags === under.flags[cell]) return
        faint += 1
        expect(flags).toBe(CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Dim)
      })
    })
    expect(faint).toBeGreaterThan(0)
  })

  it('with a place in the budget it is as bright as ever in the very next frame, and hidden again in the one after', () => {
    const seen: (number | undefined)[] = []
    watch(1, (frame) => (frame === 40 ? 'nowhere' : left), (grid, _, frame) => { if (frame > 38 && frame < 43) seen.push((grid.flags[10 * COLS + 10] ?? 0) & CellFlag.Inverse) }, () => true)
    expect(seen).toEqual([0, CellFlag.Inverse, 0, 0])
  })

  it('it gets its light as soon as there is a place, without a call', () => {
    let may = false
    const stage = createStage({ mayFlash: () => may })
    const under = brightTerminal(METRICS)
    let region: Region = left
    const seen = (t: number): CellGrid => stage.frame(t, under, { ...VIEW, regionOf: () => region }).grid
    stage.show('1', cover(null), 0, 1)
    seen(0)
    region = 'nowhere'
    expect(seen(1).flags).not.toEqual(under.flags)
    expect(stage.nextChange(1)).toBeLessThan(1.1)
    // Also when the program has left meanwhile.
    stage.remove('1')
    region = 'everywhere'
    expect([seen(1.1).chars.includes(''), stage.isEmpty]).toEqual([false, false])
    may = true
    expect(seen(1.2)).toBe(under)
    expect([stage.isEmpty, stage.nextChange(1.2)]).toEqual([true, Number.POSITIVE_INFINITY])
  })

  it('small parts, and those that move step by step, are followed at once', () => {
    const stage = createStage({ mayFlash: never })
    const under = brightTerminal(METRICS)
    stage.show('1', cover(null), 0, 1)
    for (let frame = 0; frame < 40; frame += 1) {
      const region = { left: 20 + frame, top: 5, right: 32 + frame, bottom: 12 }
      const { grid } = stage.frame(frame / 30, under, { ...VIEW, regionOf: () => region })
      expect(stage.covered).toEqual([region])
      expect(grid.flags.every((flags, cell) => isInside(region, cell) || flags === under.flags[cell])).toBe(true)
    }
  })
})

/** A few things of any kind, each with a beat, a size and a way of its own. The same ones for the same seed. */
function anything(seed: number): Play {
  let state = seed * 7919 + 1
  const roll = (low: number, high: number): number => {
    state = (state * 48_271) % 2_147_483_647
    return low + (state / 2_147_483_647) * (high - low)
  }
  const spot = (): readonly [number, number] => [roll(-10, 110), roll(-5, 30)]
  const things = Array.from({ length: Math.ceil(roll(0, 5)) }, () => ({
    kind: Math.floor(roll(0, 5)), beat: Math.ceil(roll(0, 30)), lit: roll(0.1, 0.9), hops: roll(0, 1) < 0.3,
    start: spot(), way: [roll(-3, 3), roll(-1, 1)] as const, size: [roll(4, COLS), roll(3, ROWS)] as const, fill: roll(0.1, 1.5),
  }))
  return (stage, t, frame) => {
    things.forEach(({ kind, beat, lit, hops, start, way, size: [width, height], fill }, index) => {
      const phase = (frame % beat) / beat
      const id = `${index}`
      if (phase >= lit) {
        stage.remove(id)
        return
      }
      const [x, y] = hops ? spot() : [start[0] + ((way[0] * frame) % 60), start[1] + ((way[1] * frame) % 20)]
      const [col, row, cols, rows] = [Math.max(0, Math.round(x)), Math.max(0, Math.round(y)), Math.ceil(width), Math.ceil(height)]
      const tone = fill > 0.8 ? 'inverse' : 'normal'
      const kinds: readonly (() => Scene)[] = [
        () => scene([rect('r', { at: [x, y], size: [width, height], fill })]),
        () => scene([{ type: 'circle', id: 'c', blink: 0, light: 1, width: 1.5, spin: 0, fill, center: [x, y], radius: Math.max(0.5, height * phase) }]),
        () => scene(Array.from({ length: rows }, (_, line) => text(`t${line}`, (roll(0, 1) < 0.5 ? ' ' : 'x').repeat(cols), Math.round(x), Math.round(y) + line, { tone }))),
        () => cover(area(cols, rows, col, row)),
        () => scene([rect('r', { at: [x, y], size: [width, height], fill, blink: Math.ceil(beat / 5) / 2, spin: way[0] * 90 })]),
      ]
      stage.show(id, kinds[kind]?.() ?? scene([]), t)
    })
  }
}

describe('NFR-08 whatever a program plays: never more than three flashes a second', () => {
  it.each(Array.from({ length: 24 }, (_, index) => index + 1))('program %i', (seed) => {
    const under = (): CellGrid => (seed % 3 === 0 ? blankTerminal() : brightTerminal(METRICS))
    expect(run(anything(seed), under()).meter.areaBeyond(3)).toBe(0)
    // The bell has the whole budget. The meter counts all of a place where only the edge of something small passes.
    const withBell = run(anything(seed), under(), (director, t) => { director.bell(t) })
    expect(withBell.meter.areaBeyond(3)).toBeLessThan(2 * QUARTER_FIELD)
  })
})

describe('NFR-08 what is no flash is left alone, even when there is no room for one', () => {
  /** `isThere`: what the first frame shows has been there before. */
  const plain = (play: Play, under: CellGrid, seconds = 3, isThere = false): void => {
    const [held, free] = [createStage({ mayFlash: never }), createStage()]
    for (let frame = 0; frame < seconds / FRAME; frame += 1) {
      const t = 10 + frame * FRAME
      for (const stage of [held, free]) play(stage, t, frame)
      if (isThere && frame === 0) for (const stage of [held, free]) stage.reset(t)
      const [one, other] = [held.frame(t, under, VIEW), free.frame(t, under, VIEW)]
      expect(strokes(one)).toEqual(strokes(other))
      expect(one.grid.flags).toEqual(other.grid.flags)
      expect(one.grid.chars).toEqual(other.grid.chars)
      if (frame > 2) expect(held.covered).toEqual(free.covered)
    }
  }

  it.each([1, 2])('a window that moves %i cells on every other frame', (speed) => {
    const window = (stage: Stage, t: number, frame: number): void => { if (frame % 2 === 0) stage.show('k', cover(area(24, 8, 2 + ((frame / 2) * speed) % 54, 6)), t) }
    // Once across the screen.
    plain(window, brightTerminal(METRICS), Math.min(3, (54 / speed) * 2 * FRAME))
  })

  it.each([5, 20, 60, 75])('a large shape that crosses the screen, %i cells a second', (speed) => {
    plain((stage, t) => { stage.show('k', scene([rect('r', { at: [2 + (t - 10) * speed, 5], size: [20, 10] })]), t) }, blankTerminal(), 90 / speed, true)
  })

  it('small things, however fast and wherever they come and go', () => {
    plain((stage, t, frame) => {
      const spot = (index: number): SceneElement => rect(`r${index}`, { at: [((index + frame) * 31) % 76, ((index + frame) * 7) % 22], size: [2, 1] })
      if (frame % 8 === 0) stage.show('k', scene([spot(0), spot(1), spot(2)]), t)
    }, blankTerminal())
    plain(toggled(cover(area(10, 6))), brightTerminal(METRICS))
  })

  it('text that is written anew all the time', () => {
    const words = (frame: number, row: number): string => Array.from({ length: 60 }, (_, col) => ((col * 7 + row * 13 + frame) % 6 === 0 ? ' ' : 'x')).join('')
    plain((stage, t, frame) => { if (frame % 6 === 0) stage.show('k', scene(Array.from({ length: 20 }, (_, row) => text(`t${row}`, words(frame, row), 4, row)), { opaque: false }), t) }, blankTerminal())
  })

  it('SCENE-03 a scene that is cleared and drawn again before anybody has seen it gone', () => {
    const bright = scene([rect('r'), text('t', 'steady', 3, 3)], { opaque: true })
    const [again, once] = [createStage(), createStage()]
    const under = brightTerminal(METRICS)
    once.show('k', bright, 10)
    for (let frame = 0; frame < 120; frame += 1) {
      const t = 10 + frame * FRAME
      if (frame % 6 === 0) {
        again.remove('k')
        again.show('k', bright, t)
      }
      const [one, other] = [again.frame(t, under, VIEW), once.frame(t, under, VIEW)]
      expect(brightest(one)).toBe(1)
      expect(strokes(one)).toEqual(strokes(other))
      expect(one.grid.chars).toEqual(other.grid.chars)
    }
  })

  it('a steady surface through which something flashes that is held back', () => {
    const steady = rect('steady', { fill: 0.6 })
    const stage = createStage({ mayFlash: never })
    const under = blankTerminal()
    // It may come on.
    const lit = createStage()
    const meters = [stage, lit].map((one) => ({ one, light: [] as Float64Array[] }))
    for (const { one, light } of meters) {
      one.show('steady', scene([steady]), 10)
      one.reset(10)
      for (let frame = 0; frame < 60; frame += 1) {
        const t = 10 + frame * FRAME
        if (frame % 4 === 2) one.show('flash', scene([rect('f', { at: [30, 6], size: [20, 12] })], { id: 'flash' }), t)
        if (frame % 4 === 0) one.remove('flash')
        light.push(lightOf(one.frame(t, under, VIEW), METRICS))
      }
    }
    const beside = 12 * (COLS / 2) + 5
    const inside = 12 * (COLS / 2) + 20
    const before = meters[0]?.light[0]?.[beside] ?? 0
    expect(before).toBeGreaterThan(0.3)
    for (const light of meters[0]?.light ?? []) {
      expect(light[beside]).toBeCloseTo(before, 2)
      expect(Math.abs((light[inside] ?? 0) - before)).toBeLessThan(0.1)
    }
  })
})

describe('NFR-08 what has to wait', () => {
  it('something that spreads within a moment is one flash, and needs one place', () => {
    const granted: number[] = []
    let last = Number.NEGATIVE_INFINITY
    const stage = createStage({
      mayFlash: (t, since) => {
        if (since === undefined && t - last < 0.35) return false
        if (since !== undefined && since !== last) return false
        if (since === undefined) granted.push(t)
        last = t
        return true
      },
    })
    const under = blankTerminal()
    for (let frame = 0; frame < 40; frame += 1) {
      const t = 10 + frame * FRAME
      const reach = Math.min(1, frame / 15)
      stage.show('k', scene([rect('r', { at: [(COLS / 2) * (1 - reach), (ROWS / 2) * (1 - reach)], size: [COLS * reach, ROWS * reach] })]), t)
      const frameLight = lightOf(stage.frame(t, under, VIEW), METRICS)
      if (reach > 0.1) expect(brightest(stage.frame(t, under, VIEW))).toBe(1)
      if (reach === 1) expect(Math.min(...frameLight)).toBeGreaterThan(0.7)
    }
    expect(granted).toHaveLength(1)
  })

  it('stays hidden, pictures and the cursor too, until there is a place', () => {
    let may = false
    const stage = createStage({ mayFlash: () => may })
    const under = blankTerminal()
    const seen = (t: number): StageFrame => stage.frame(t, under, VIEW)
    stage.show('k', cover(area(40, 10, 10, 4)), 0)
    seen(0)
    const hidden = { left: 10, top: 4, right: 50, bottom: 14 }
    expect(stage.covered).toEqual([hidden])
    stage.remove('k')
    under.chars.fill('#')
    under.revision += 1
    expect(stage.isEmpty).toBe(false)
    const { grid } = seen(1)
    expect([grid.chars[5 * COLS + 9], grid.chars[5 * COLS + 10], grid.chars[5 * COLS + 49], grid.chars[5 * COLS + 50]]).toEqual(['#', '', '', '#'])
    expect(stage.covered).toEqual([hidden])
    expect(stage.isEmpty).toBe(false)
    expect(stage.nextChange(1)).toBeGreaterThan(1)
    expect(stage.nextChange(1)).toBeLessThan(1.1)
    // Text that is printed there meanwhile has to wait like the rest.
    may = true
    expect(seen(1.1)).toEqual({ grid: under, vectors: null })
    expect([stage.covered, stage.isEmpty, stage.nextChange(1.1)]).toEqual([[], true, Number.POSITIVE_INFINITY])
  })

  it('SCENE-03 gives the terminal back when a scene goes, also while a bell never stops', () => {
    const { frames } = run((stage, t, frame) => {
      if (frame === 0) stage.show('k', cover(null), t)
      if (frame === 60) stage.remove('k')
    }, brightTerminal(METRICS), (director, t) => { director.bell(t) })
    const seen = frames.findIndex(({ grid }, frame) => frame > 60 && ((grid.flags[0] ?? 0) & CellFlag.Inverse) !== 0)
    expect(seen).toBeGreaterThan(60)
    expect(seen * FRAME).toBeLessThan(3.5)
  })

  it('does not wait where nobody has seen it: the change of the screen has a place of its own', () => {
    const stage = createStage({ mayFlash: never })
    const under = brightTerminal(METRICS)
    stage.show('k', cover(null), 0)
    stage.frame(0, under, VIEW)
    stage.remove('k')
    stage.show('bright', scene([rect('r', { size: [COLS / 2, ROWS] })]), 5)
    stage.reset(5)
    const frame = stage.frame(5, under, VIEW)
    expect([brightest(frame), stage.covered]).toEqual([1, []])
    // That goes for this one frame only.
    stage.remove('bright')
    stage.reset(6)
    expect(stage.isEmpty).toBe(true)
    stage.show('late', scene([rect('r')]), 7)
    expect(brightest(stage.frame(7, under, VIEW))).toBeLessThan(0.2)
  })

  it('keeps a bounded list of what is hidden, whatever comes and goes', () => {
    const stage = createStage({ mayFlash: never })
    const under = brightTerminal(METRICS)
    for (let frame = 0; frame < 300; frame += 1) {
      stage.show('k', cover(area(1 + ((frame * 7) % 40), 1 + ((frame * 5) % 12), (frame * 11) % 60, (frame * 3) % 20)), frame * FRAME)
      stage.show('l', cover(area(1 + ((frame * 3) % 30), 1 + ((frame * 11) % 12), (frame * 17) % 60, (frame * 7) % 20)), frame * FRAME)
      stage.frame(frame * FRAME, under, VIEW)
      expect(stage.covered.length).toBeLessThanOrEqual(64)
      for (const { left, top, right, bottom } of stage.covered) expect(left < right && top < bottom).toBe(true)
    }
  })

  it('SCENE-02 halves of wide characters go with what hides them', () => {
    const stage = createStage()
    const under = blankTerminal()
    under.chars[10] = '語'
    under.flags[10] = (under.flags[10] ?? 0) | (1 << 8)
    under.flags[11] = (under.flags[11] ?? 0) | (1 << 9)
    stage.show('k', cover(area(5, 1, 11, 0)), 0)
    const { grid } = stage.frame(0, under, VIEW)
    expect([grid.chars[10], (grid.flags[10] ?? 0) & (1 << 8)]).toEqual(['', 0])
  })
})
