import { marksOf, type ApiCall, type ScreenPart } from '@shared/api'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createPrograms } from '../api'
import { scene } from '../api/testing'
import type { Channel } from '../channels'
import { computeLayout, HOUSING } from '../chassis/layout'
import { STROKE_FLOATS } from '../contracts/pictures'
import { frameOf } from '../parts'
import type { GridMetrics } from '../contracts/render'
import { createEffectsDirector } from '../effects'
import { createStage } from '../scene'
import { createFlashMeter, lightOf } from '../scene/testing'
import { createTestSession } from '../terminal/testing'
import { createScreenPictures, type ScreenPicture } from './screen-pictures'

const METRICS = { cols: 40, rows: 10, cellWidth: 10, cellHeight: 20, originX: 0, originY: 0 }
const NEVER = Number.POSITIVE_INFINITY
const PART: ScreenPart = { marks: '0123456789abcdef', cols: 20, rows: 10 }

const at = (row: number, col: number, text = ''): string => `\x1b[${row + 1};${col + 1}H${text}`
const marked = (col: number, { marks, cols, rows } = PART): string => {
  const [first, last] = marksOf(marks)
  return at(0, col, first) + at(rows - 1, col + cols - 1, last)
}
/** A window of tmux with a shell beside a game, whose cells begin at this column. */
const window = (col: number): string => `\x1b[2J${Array.from({ length: 10 }, (_, row) => at(row, 0, '.'.repeat(40))).join('')}${marked(col)}`

/** The terminal, the programs and the stage as the app joins them. */
function setUp(metrics: GridMetrics = METRICS) {
  const { cols, rows } = metrics
  const { session, feed, clock } = createTestSession(cols, rows)
  const director = createEffectsDirector({ reducedMotion: () => false, random: () => 0.5 })
  director.powerOn(clock.time - 10)
  const programs = createPrograms({
    now: () => clock.time, wake: () => undefined,
    channel: () => ({ number: 1, cols, rows }),
    frameOf: (_, part) => frameOf(session.screenMarks, part),
    tuned: () => 'one', user: () => DEFAULT_SETTINGS, cell: () => ({ width: 10, height: 20 }), reducedMotion: () => false, screen: () => 'terminal',
    idle: { mayCover: () => true, cover: () => undefined, uncover: () => undefined },
    director: { play: () => true, mayChange: () => true }, degauss: () => true,
    voices: { keyClick: () => undefined, relay: () => undefined, bell: () => undefined, chime: () => undefined, thump: () => undefined, ping: () => undefined },
    offerOsd: () => true, setClaims: () => undefined, tell: () => undefined, createStage: () => createStage({ mayFlash: director.mayChange }),
  })
  const frame = { grid: session.grid, vectors: null }
  const pictureOf = createScreenPictures({
    bootSession: () => null,
    channel: () => ({ session, images: { visible: () => [], isAnimating: () => false, nextChange: () => NEVER } as unknown as Channel['images'], progress: { at: () => null, nextChange: () => NEVER } }),
    panel: { frame: () => ({ ...frame, cursor: session.cursor, highlighted: null }), fontSize: 25, metrics, isAnimating: () => false, nextChange: () => NEVER },
    radar: { frame: () => ({ ...frame, vectors: { strokes: new Float32Array(), count: 0, revision: 0 } }), nextChange: () => NEVER },
    programs, links: { draw: (grid) => grid }, isSearching: () => false,
    view: () => ({ layout: computeLayout({ width: 1283, height: 861 }), form: HOUSING, dpr: 2, fontSize: 25, metrics }),
    settings: () => DEFAULT_SETTINGS, reducedMotion: () => false, presentAt: () => 0,
  })
  const ask = (call: ApiCall): void => { expect(programs.request({ ticket: 1, client: 1, session: 'one', call })).toHaveProperty('result') }
  /** The next frame, 10 ms later. */
  const show = async (text = '', seconds = 0.01): Promise<ScreenPicture> => {
    await feed(text)
    clock.time += seconds
    return pictureOf('terminal', clock.time)
  }
  return { ask, show, programs, clock }
}

const row = ({ grid }: ScreenPicture, index: number): string => grid.chars.slice(index * 40, (index + 1) * 40).map((char) => char || ' ').join('')
/** From the first to the last column with light of a scene; null without any. */
const lit = ({ vectors }: ScreenPicture): readonly [number, number] | null => {
  const xs = Array.from({ length: vectors?.count ?? 0 }, (_, index) => [...(vectors?.strokes ?? []).slice(index * STROKE_FLOATS, index * STROKE_FLOATS + 3)]).flatMap(([x0 = 0, , x1 = 0]) => [x0, x1])
  return xs.length === 0 ? null : [Math.floor(Math.min(...xs) / 10), Math.floor(Math.max(...xs) / 10)]
}

describe('REMOTE-42 the light of a game beside a shell, from the text to the picture', () => {
  const border = scene('hud', { elements: [
    { type: 'rect', id: 'r', blink: 0, light: 1, width: 1.5, spin: 0, fill: 0, at: [0, 0], size: [20, 10] },
    { type: 'text', id: 't', blink: 0, at: [2, 1], text: 'GAME', align: 'left', tone: 'normal' },
  ] })

  it('lies in its pane, goes along with it, and is gone with its window', async () => {
    const { ask, show, programs, clock } = setUp()
    ask({ method: 'hello', name: 'game', part: PART })
    ask({ method: 'scene.show', scene: border })
    // Nobody knows yet where it is.
    const early = await show(window(20).replaceAll(/\u{10eeed}\p{M}*/gu, '.'))
    expect([lit(early), row(early, 1)]).toEqual([null, '.'.repeat(40)])

    const there = await show(window(20))
    expect([lit(there), row(there, 1)]).toEqual([[20, 39], `${'.'.repeat(22)}GAME${'.'.repeat(14)}`])
    // The marks are blanks.
    expect([row(there, 0), row(there, 9)]).toEqual([`${'.'.repeat(20)} ${'.'.repeat(19)}`, `${'.'.repeat(39)} `])
    expect(programs.scenes).toEqual([{ id: 'hud', place: 'terminal', elements: 2, frame: { left: 20, top: 0, right: 40, bottom: 10 } }])

    const moved = await show(window(0))
    expect([lit(moved), row(moved, 1)]).toEqual([[0, 19], `..GAME${'.'.repeat(34)}`])

    // For a beat the marks may come back: until then the last whole picture stays, and no light is over another text.
    const between = await show('\x1b[2J$ ls')
    expect([lit(between), row(between, 1), between.pending]).toEqual([lit(moved), row(moved, 1), true])
    // Nothing else wakes the picture up in time.
    expect(between.next - clock.time).toBeLessThan(1 / 60)
    const gone = await show('', 1 / 60)
    expect([lit(gone), row(gone, 1).trim(), gone.next]).toEqual([null, '', NEVER])
    expect(programs.scenes).toMatchObject([{ id: 'hud', frame: null }])

    expect(lit(await show(window(20)))).toEqual([20, 39])
  })

  it('comes with a smaller pane once the program has told its size and written its mark', async () => {
    const { ask, show } = setUp()
    ask({ method: 'hello', name: 'game', part: PART })
    ask({ method: 'scene.show', scene: border })
    expect(lit(await show(window(20)))).toEqual([20, 39])
    const smaller = { ...PART, cols: 10 }
    ask({ method: 'part.set', part: smaller })
    expect(lit(await show())).toBeNull()
    expect(lit(await show(at(9, 39, '.') + marked(20, smaller).slice(marked(20, smaller).indexOf('\x1b', 1))))).toEqual([20, 29])
  })

  it('stays with the last whole picture while tmux draws the next one', async () => {
    const { ask, show } = setUp()
    ask({ method: 'hello', name: 'game', part: PART })
    ask({ method: 'scene.show', scene: border })
    await show(window(20))
    const during = await show(`\x1b[?2026h${window(0)}`)
    expect([lit(during), row(during, 1).indexOf('GAME')]).toEqual([[20, 39], 22])
    const after = await show('\x1b[?2026l')
    expect([lit(after), row(after, 1).indexOf('GAME')]).toEqual([[0, 19], 2])
  })
})

describe('NFR-08, REMOTE-42 a game that turns its plates bright while nobody can tell where it is', () => {
  const BIG: GridMetrics = { ...METRICS, cols: 60, rows: 28 }
  const OWN: ScreenPart = { ...PART, cols: 50, rows: 26 }
  const [first] = marksOf(OWN.marks)
  const plates = (tone: 'normal' | 'inverse'): ApiCall => ({
    method: 'scene.show',
    scene: scene('hud', { elements: Array.from({ length: 26 }, (_, row) => ({ type: 'text', id: `${row}`, blink: 0, at: [0, row], text: ' '.repeat(50), align: 'left', tone } as const)) }),
  })
  const part = (marks: string): ApiCall => ({ method: 'part.set', part: { ...OWN, marks } })

  it.each([1, 2, 3, 4].flatMap((frames) => [[frames, 'takes its first mark away'], [frames, 'names marks that are nowhere']] as const))('in steps of %i frames, when it %s', async (frames, how) => {
    const { ask, show, clock } = setUp(BIG)
    const isByMarks = how.startsWith('takes')
    ask({ method: 'hello', name: 'game', part: OWN })
    await show(`\x1b[7m${Array.from({ length: BIG.rows }, (_, row) => at(row, 0, '#'.repeat(BIG.cols))).join('')}\x1b[m${marked(0, OWN)}`)
    const meter = createFlashMeter(BIG)
    for (let frame = 0; frame < 180; frame += 1) {
      let text = ''
      if (frame % frames === 0) {
        const step = (frame / frames) % 4
        if (step === 0 || step === 3) ask(plates('normal'))
        if (step === 1) ask(plates('inverse'))
        if (step === 1 || step === 2) {
          const isGone = step === 1
          if (isByMarks) text = at(0, 0, isGone ? '\x1b[7m#\x1b[m' : first)
          else ask(part(isGone ? 'f'.repeat(16) : OWN.marks))
        }
      }
      const { grid, vectors } = await show(text, 1 / 60)
      meter.see(clock.time, lightOf({ grid, vectors }, BIG))
    }
    expect(meter.areaBeyond(3)).toBe(0)
    // It is not simply dark.
    expect(meter.most).toBeGreaterThan(0)
  })
})
