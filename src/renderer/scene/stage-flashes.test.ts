import type { RectElement, Scene, SceneArea, SceneElement, TextElement } from '@shared/api'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createEffectsDirector, type EffectsDirector } from '../effects/director'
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

/** Some seconds of the whole picture: what a program plays, over this terminal, while the monitor has its own troubles. */
function run(play: Play, under: CellGrid, trouble: Trouble = () => undefined, seconds = 4): Run {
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
  const meter = createFlashMeter(METRICS)
  const frames = Array.from({ length: Math.round(seconds / FRAME) }, (_, frame) => {
    const t = 10 + frame * FRAME
    trouble(director, t, frame)
    play(stage, t, frame)
    const shown = stage.isEmpty ? { grid: under, vectors: null } : stage.frame(t, under, VIEW)
    stage.painted()
    const { flash, glitch, noise, roll } = director.signal(t, DEFAULT_SETTINGS)
    // As much as they can add to the light of any place.
    const effects = 0.45 * flash + 0.4 * glitch + 0.6 * noise + 0.5 * roll
    meter.see(t, lightOf(shown, METRICS).map((light) => light + effects))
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
    const steady = rect('steady', { fill: 0.4 })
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
