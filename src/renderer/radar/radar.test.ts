import { describe, expect, it } from 'vitest'
import type { ProcessInfo } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import { computeLayout, type ChassisLayout } from '../chassis/layout'
import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS, type VectorScene } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { computeGridMetrics } from '../gpu/text'
import { panelFontSize } from '../panel/panel-font-size'
import { FRAMES_PER_SECOND } from '../scene/motion'
import { pointAt } from '../scene/sonar/draw'
import { bearingOf, distanceOf } from './echo-place'
import { createRadar } from './radar'
import { scopeOf } from './scope'
import { STILL_SECONDS, SWEEP_SECONDS } from './sweep'

const MB = 1024 * 1024

interface View {
  readonly layout: ChassisLayout
  readonly metrics: GridMetrics
  readonly still: boolean
  readonly tube: Pick<Settings, 'phosphor' | 'effects'>
}

const viewOf = (width: number, height: number, still = false): View => {
  const layout = computeLayout({ width, height })
  return { layout, metrics: computeGridMetrics(layout.screen, panelFontSize({ width, height }, 2), 2, layout.scale), still, tube: { phosphor: 'amber', effects: 'full' } }
}
const SMALL = viewOf(720, 520)
const LARGE = viewOf(1800, 1100)

const process = (pid: number, name: string, cpu: number, memory = 40 * MB): ProcessInfo => ({ pid, parent: 1, name, cpu, memory })

const BUSY = ['node', 'Google Chrome Helper (Renderer)', 'com.apple.WebKit.WebContent', 'rustc', 'kernel task', 'postgres', 'vim', 'WindowServer']
/** `count` processes, of which the first eight are busy. */
const crowd = (count: number): ProcessInfo[] =>
  Array.from({ length: count }, (_, index) => process(300 + index * 7, BUSY[index] ?? `idle${index}`, index < 8 ? 180 - index * 20 : 0, (index % 50) * 20 * MB))

const lines = (grid: CellGrid): string[] =>
  Array.from({ length: grid.rows }, (_, row) => grid.chars.slice(row * grid.cols, (row + 1) * grid.cols).map((char) => char || ' ').join(''))
const text = (grid: CellGrid): string => lines(grid).join('\n')
const strokesOf = ({ strokes, count }: VectorScene): number[] => [...strokes.subarray(0, count * STROKE_FLOATS)]

/** Light of the echo of a process that lies where this load puts it; 0 when there is none. */
function lightOf(vectors: VectorScene, { layout, metrics }: View, { pid, cpu }: ProcessInfo): number {
  const { x, y } = pointAt(scopeOf(layout, metrics), bearingOf(pid), distanceOf(cpu, pid))
  const strokes = strokesOf(vectors)
  let light = 0
  for (let index = 0; index < strokes.length; index += STROKE_FLOATS) {
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, , found = 0] = strokes.slice(index, index + 6)
    if (Math.abs((x0 + x1) / 2 - x) < 0.01 && Math.abs((y0 + y1) / 2 - y) < 0.01) light = Math.max(light, found)
  }
  return light
}

/** Runs the radar like the app would, and returns the last frame. */
function run(radar: ReturnType<typeof createRadar>, from: number, to: number, view: View): ReturnType<ReturnType<typeof createRadar>['frame']> {
  let frame = radar.frame(from, view)
  for (let t = from; t <= to; t += 1 / FRAMES_PER_SECOND) {
    frame = radar.frame(t, view)
    radar.painted()
  }
  return frame
}

describe('process radar', () => {
  it('RADAR-04 shows and asks for nothing while hidden', () => {
    const radar = createRadar()
    expect(radar.isShown).toBe(false)
    expect(radar.nextChange(5)).toBe(Number.POSITIVE_INFINITY)
    expect(radar.summary).toBe('')
    radar.update(1, crowd(20))
    const { grid, vectors } = radar.frame(2, SMALL)
    expect(text(grid).trim()).toBe('')
    expect(vectors.count).toBe(0)
    expect(radar.summary).toBe('')
  })

  it('RADAR-04 wants at most 30 frames a second', () => {
    const radar = createRadar()
    radar.show(10)
    expect(radar.isShown).toBe(true)
    radar.frame(10, SMALL)
    expect(radar.nextChange(10)).toBeCloseTo(10 + 1 / 30, 9)
    radar.hide()
    expect(radar.isShown).toBe(false)
    expect(radar.nextChange(11)).toBe(Number.POSITIVE_INFINITY)
  })

  it('RADAR-06 names the number of processes and the busiest one', () => {
    const radar = createRadar()
    radar.show(0)
    expect(radar.summary).toBe('0 processes')
    radar.update(0.1, [...crowd(214)])
    expect(radar.summary).toBe('214 processes, busiest: node 180 %')
    radar.hide()
    expect(radar.summary).toBe('')
  })

  it.each([['720 x 520', SMALL], ['1800 x 1100', LARGE]])('RADAR-02 labels the eight busiest of 300, whole and apart, at %s', (_size, view) => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, crowd(300))
    const { grid } = run(radar, 0.1, SWEEP_SECONDS + 0.2, view)
    const screen = text(grid)
    for (const [index, name] of ['node', 'Google', 'WebContent', 'rustc', 'kernel', 'postgres', 'vim', 'Window'].entries()) {
      expect(screen).toMatch(new RegExp(`(^|\\s)${name}[^\\n]{0,12} ${300 + index * 7} ${180 - index * 20}%(\\s|$)`, 'm'))
    }
    expect(screen).not.toContain('idle')
    expect(screen).toContain('300 PROCESSES')
    expect(screen).toContain('LOAD 8.80')
    expect(screen).toContain('RINGS % CPU')
    for (const ring of ['1', '10', '100']) expect(screen).toMatch(new RegExp(`(^|\\s)${ring}(\\s|$)`, 'm'))
  })

  it('writes the bearings where there is room for them', () => {
    const radar = createRadar()
    radar.show(0)
    expect(text(radar.frame(0, LARGE).grid)).toMatch(/000[\s\S]*270[\s\S]*090[\s\S]*180/)
    expect(text(radar.frame(0, SMALL).grid)).not.toContain('090')
  })

  it('RADAR-02 an echo appears only when the beam passes it, within a sweep', () => {
    const still = { ...SMALL, still: true }
    const empty = createRadar()
    empty.show(0)
    const bare = empty.frame(0, still).vectors.count

    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, [process(4312, 'node', 50)])
    expect(text(radar.frame(0.1, SMALL).grid)).not.toContain('node')
    expect(text(run(radar, 0.1, 4, SMALL).grid)).not.toContain('node')
    const { grid } = run(radar, 4, 0.1 + SWEEP_SECONDS, SMALL)
    expect(text(grid)).toContain('node 4312 50%')
    // The echo, its mark and the line to its label.
    expect(radar.frame(0.2 + SWEEP_SECONDS, still).vectors.count).toBeGreaterThan(bare + 4)
  })

  it('RADAR-02 an ended process fades and is gone within two sweeps', () => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, [process(4312, 'node', 50), process(77, 'vim', 3)])
    run(radar, 0.1, 6, SMALL)
    const ended = process(4312, 'node', 50)
    const steps = [lightOf(radar.frame(6, SMALL).vectors, SMALL, ended)]
    expect(steps[0]).toBeGreaterThan(0.7)
    radar.update(6, [process(77, 'vim', 3)])
    for (let t = 6; t < 9; t += 1 / FRAMES_PER_SECOND) steps.push(lightOf(radar.frame(t, SMALL).vectors, SMALL, ended))
    // It fades, it does not go out.
    for (const [index, light] of steps.slice(1).entries()) expect((steps[index] ?? 0) - light).toBeLessThan(0.1)
    expect(steps.at(-1)).toBe(0)
    const { grid, vectors } = run(radar, 9, 6 + 2 * SWEEP_SECONDS, SMALL)
    expect(text(grid)).toContain('vim 77 3%')
    expect(text(grid)).not.toContain('node')
    expect(lightOf(vectors, SMALL, ended)).toBe(0)
    expect(lightOf(vectors, SMALL, process(77, 'vim', 3))).toBeGreaterThan(0.7)
  })

  it('RADAR-02 never labels one that is not among the eight busiest, not even while the scope fills', () => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, crowd(300))
    for (let t = 0.1; t < SWEEP_SECONDS + 0.2; t += 1 / FRAMES_PER_SECOND) expect(text(radar.frame(t, SMALL).grid)).not.toContain('idle')
  })

  it.each([['720 x 520', SMALL], ['1800 x 1100', LARGE]])('RADAR-02 keeps the echoes under a label dark enough to read it at %s', (_size, view) => {
    const processes = crowd(500)
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, processes)
    const { metrics } = view
    const scope = scopeOf(view.layout, metrics)
    let covered = 0
    for (let t = 0.1; t < 2 * SWEEP_SECONDS; t += 1 / 10) {
      const { grid, vectors } = radar.frame(t, view)
      if (t < SWEEP_SECONDS + 0.2) continue
      for (const idle of processes.slice(8, 80)) {
        const { x, y } = pointAt(scope, bearingOf(idle.pid), distanceOf(idle.cpu, idle.pid))
        const [col, row] = [Math.floor((x - metrics.originX) / metrics.cellWidth), Math.floor((y - metrics.originY) / metrics.cellHeight)]
        const light = lightOf(vectors, view, idle)
        expect(light).toBeGreaterThan(0)
        if ((grid.chars[row * grid.cols + col] ?? '') === '') continue
        covered += 1
        expect(light).toBeLessThan(0.2)
      }
    }
    expect(covered).toBeGreaterThan(0)
  })

  it('RADAR-02 shows the load an echo had when the beam last struck it', () => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, [process(4312, 'node', 50)])
    run(radar, 0.1, 5.2, SMALL)
    radar.update(5.3, [process(4312, 'node', 99)])
    // The beam comes round to it 4.8 s after it has started a turn.
    expect((bearingOf(4312) / (2 * Math.PI)) * SWEEP_SECONDS).toBeCloseTo(4.8, 1)
    expect(text(run(radar, 5.3, SWEEP_SECONDS + 4.7, SMALL).grid)).toContain('node 4312 50%')
    expect(text(run(radar, SWEEP_SECONDS + 4.7, SWEEP_SECONDS + 4.9, SMALL).grid)).toContain('node 4312 99%')
  })

  it('moves: the beam turns from frame to frame', () => {
    const radar = createRadar()
    radar.show(0)
    const first = strokesOf(radar.frame(1, SMALL).vectors)
    const revision = radar.frame(1, SMALL).vectors.revision
    const second = radar.frame(1 + 1 / 30, SMALL).vectors
    expect(strokesOf(second)).not.toEqual(first)
    expect(second.revision).not.toBe(revision)
  })

  it('RADAR-01 the beam reaches back over the frames that never got to the tube', () => {
    const start = (): ReturnType<typeof createRadar> => {
      const radar = createRadar()
      radar.show(0)
      radar.frame(1, SMALL)
      radar.painted()
      return radar
    }
    const [steady, skipping] = [start(), start()]
    const whole = strokesOf(steady.frame(1.06, SMALL).vectors)
    skipping.frame(1.03, SMALL)
    expect(strokesOf(skipping.frame(1.06, SMALL).vectors)).toEqual(whole)
    const seen = start()
    seen.frame(1.03, SMALL)
    seen.painted()
    expect(strokesOf(seen.frame(1.06, SMALL).vectors)).not.toEqual(whole)
  })

  it('RADAR-05 stands still with reduced motion: redrawn every 2 s, equal in between', () => {
    const still = { ...SMALL, still: true }
    const radar = createRadar()
    radar.show(100)
    radar.update(100.1, crowd(40))
    const first = radar.frame(100.2, still)
    const [strokes, gridRevision, vectorRevision, screen] = [strokesOf(first.vectors), first.grid.revision, first.vectors.revision, text(first.grid)]
    expect(screen).toContain('node 300 180%')
    expect(radar.nextChange(100.2)).toBeCloseTo(100 + STILL_SECONDS, 9)

    radar.update(101, [...crowd(40), process(9, 'new', 300)])
    const second = radar.frame(101.9, still)
    expect(strokesOf(second.vectors)).toEqual(strokes)
    expect(second.vectors.revision).toBe(vectorRevision)
    expect(second.grid.revision).toBe(gridRevision)
    expect(text(second.grid)).toBe(screen)

    const third = radar.frame(102.01, still)
    expect(text(third.grid)).toContain('new 9 300%')
    expect(third.grid.revision).toBeGreaterThan(gridRevision)
    expect(third.vectors.revision).not.toBe(vectorRevision)
    expect(radar.nextChange(102.01)).toBeCloseTo(100 + 2 * STILL_SECONDS, 9)
  })

  it('RADAR-05 redraws exactly when it said it would, whatever the rounding', () => {
    const still = { ...SMALL, still: true }
    for (let start = 0.1; start < 40; start += 0.7) {
      const radar = createRadar()
      radar.show(start)
      radar.update(start, crowd(3))
      radar.frame(start, still)
      for (let t = start, turn = 1; turn <= 5; turn += 1) {
        const next = radar.nextChange(t)
        const { revision } = radar.frame(t, still).vectors
        expect(radar.frame(next, still).vectors.revision).not.toBe(revision)
        expect(radar.nextChange(next)).toBeCloseTo(start + (turn + 1) * STILL_SECONDS, 6)
        t = next
      }
    }
  })

  it('RADAR-05 draws no beam with reduced motion', () => {
    const moving = createRadar()
    const still = createRadar()
    moving.show(0)
    still.show(0)
    expect(still.frame(1, { ...LARGE, still: true }).vectors.count).toBeLessThan(moving.frame(1, LARGE).vectors.count)
  })

  it('RADAR-02 keeps every echo where it is between updates', () => {
    const still = { ...SMALL, still: true }
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, crowd(200))
    const first = strokesOf(radar.frame(0.2, still).vectors)
    radar.update(2.1, crowd(200))
    radar.update(4.1, [...crowd(200)].reverse())
    expect(strokesOf(radar.frame(4.5, still).vectors)).toEqual(first)
  })

  it.each([['720 x 520', SMALL], ['1800 x 1100', LARGE]])('stays within about 1500 strokes a frame with 500 processes at %s', (_size, view) => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, crowd(500))
    let most = 0
    for (let t = 0.1; t < 2 * SWEEP_SECONDS; t += 1 / FRAMES_PER_SECOND) most = Math.max(most, radar.frame(t, view).vectors.count)
    expect(most).toBeGreaterThan(500)
    expect(most).toBeLessThanOrEqual(1500)
  })

  it('NFR-09 survives a flood of processes with hostile names', () => {
    const radar = createRadar()
    radar.show(0)
    const flood = Array.from({ length: 20_000 }, (_, index) => process(index + 1, `\u001b]0;evil\u0007\n${'x'.repeat(500)}`, index % 97, Number.NaN))
    radar.update(0.1, flood)
    const { grid, vectors } = run(radar, 0.1, SWEEP_SECONDS + 0.2, SMALL)
    expect(vectors.count).toBeLessThanOrEqual(1500)
    expect(grid.chars.every((char) => char === '' || (char.length === 1 && char >= '!' && char !== '\u007f'))).toBe(true)
    expect(grid.chars.length).toBe(grid.cols * grid.rows)
  })

  it('keeps the strokes on the screen and the text quiet', () => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, crowd(300))
    const { grid, vectors } = run(radar, 0.1, 7, LARGE)
    const { width, height } = LARGE.layout.screen
    const strokes = strokesOf(vectors)
    for (let index = 0; index < strokes.length; index += STROKE_FLOATS) {
      const [x0 = -1, y0 = -1, x1 = -1, y1 = -1, pen = 0, light = -1] = strokes.slice(index, index + 6)
      for (const x of [x0, x1]) expect(x >= 0 && x <= width).toBe(true)
      for (const y of [y0, y1]) expect(y >= 0 && y <= height).toBe(true)
      expect(pen).toBeGreaterThan(0)
      expect(light > 0 && light <= 2).toBe(true)
    }
    // No cell is ever "freshly written": labels must not flash (NFR-08).
    expect(grid.changedAt.every((time) => time === Number.NEGATIVE_INFINITY)).toBe(true)
    expect(grid.flags.every((flags) => (flags & (CellFlag.Blink | CellFlag.Inverse)) === 0)).toBe(true)
  })

  it('starts over when it is shown again, and follows the size of the screen', () => {
    const radar = createRadar()
    radar.show(0)
    radar.update(0.1, crowd(30))
    run(radar, 0.1, 6, SMALL)
    radar.hide()
    radar.show(50)
    const { grid } = radar.frame(50.1, LARGE)
    expect([grid.cols, grid.rows]).toEqual([LARGE.metrics.cols, LARGE.metrics.rows])
    expect(text(grid)).toContain('0 PROCESSES')
    expect(text(grid)).not.toContain('node')
  })

  it('counts the idle time from where the caller says', () => {
    const radar = createRadar()
    radar.show(1000, 700)
    expect(text(radar.frame(1000, SMALL).grid)).toContain('IDLE 05:00')
    expect(text(radar.frame(1012.5, SMALL).grid)).toContain('IDLE 05:12')
    radar.hide()
    radar.show(2000)
    expect(text(radar.frame(2003, SMALL).grid)).toContain('IDLE 00:03')
  })
})
