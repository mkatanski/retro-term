import type { ProcessInfo } from '@shared/ipc'
import type { ChassisLayout } from '../chassis/layout'
import { createCellGrid, type CellGrid } from '../contracts/cell-grid'
import type { VectorScene } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { Tube } from '../gpu/crt'
import { StrokeList } from '../gpu/pictures'
import { FRAMES_PER_SECOND } from '../scene/motion'
import { createSonar, type Sonar, type SonarView } from '../scene/sonar/sonar'
import { createBoard } from '../scene/sonar/tags'
import { LABELLED, NOBODY, summaryOf, takeCensus, type Census } from './census'
import { RINGS, echoesOf, nameCells } from './echoes'
import { legendSlots } from './legend'
import { writeSlots } from './lettering'
import { scopeOf } from './scope'
import { STILL_SECONDS, SWEEP_SECONDS, stillTicks } from './sweep'

export interface RadarView {
  readonly layout: ChassisLayout
  readonly metrics: GridMetrics
  /** Reduced motion: no beam, the echoes are redrawn every STILL_SECONDS. */
  readonly still: boolean
  /** Its afterglow decides how the light behind the beam fades. */
  readonly tube: Tube
}

export interface RadarFrame {
  readonly grid: CellGrid
  readonly vectors: VectorScene
}

export interface Radar {
  readonly isShown: boolean
  /** `idleSince`: when the user was last there, for the legend; without it the count starts now. */
  show(t: number, idleSince?: number): void
  hide(): void
  /** Ignored while hidden. */
  update(t: number, processes: readonly ProcessInfo[]): void
  /** An empty picture while hidden. Draw a frame after show(), update() and at nextChange(). */
  readonly frame: (t: number, view: RadarView) => RadarFrame
  /** The last frame has got to the tube. One that has not left no light, so the next beam reaches back over its part, too. */
  readonly painted: () => void
  /** When the picture will differ next; Infinity while hidden. */
  readonly nextChange: (t: number) => number
  /** RADAR-06; '' while hidden. */
  readonly summary: string
}

/** The figures of the legend grow and shrink: this much room for them is kept free towards the middle. */
const LEGEND_SPARE = 6
const NOTHING = { count: 0, load: 0, idleSeconds: 0 }

const geometryKey = ({ layout, metrics }: RadarView): string =>
  [layout.screen.width, layout.screen.height, layout.scale, metrics.cols, metrics.rows, metrics.cellWidth, metrics.cellHeight, metrics.originX, metrics.originY].join()

/** The processes as echoes of a sonar, and the legend around it. */
export function createRadar(): Radar {
  const strokes = new StrokeList()
  let sonar: Sonar = createSonar(LABELLED)
  let grid = createCellGrid(0, 0)
  let since: number | null = null
  let idleSince = 0
  let census: Census = NOBODY
  /** What the picture shows: with a turning beam the latest, without one what was there at the last redraw. */
  let shown: Census = NOBODY
  /** What the echoes on the scope were made from. */
  let fed: { readonly census: Census; readonly cells: number } | null = null
  let still = false
  let stillTick = -1
  let lettered = ''
  let written = ''
  let drawn = ''

  const sized = (metrics: GridMetrics): void => {
    if (grid.cols === metrics.cols && grid.rows === metrics.rows) return
    const { revision } = grid
    grid = createCellGrid(metrics.cols, metrics.rows)
    grid.revision = revision + 1
    written = ''
  }

  const feed = (t: number, cols: number): void => {
    const cells = nameCells(cols)
    shown = census
    if (fed?.census === census && fed.cells === cells) return
    fed = { census, cells }
    sonar.set(t, { sweep: SWEEP_SECONDS, rings: RINGS, scale: true, echoes: echoesOf(census.readings, cells) })
  }

  /** Labels for the busiest, and the texts that never move. */
  const letter = (t: number, view: SonarView, key: string): void => {
    if (key === lettered) return
    lettered = key
    const { cols, rows } = view.metrics
    const board = createBoard(cols, rows)
    for (const slot of legendSlots(NOTHING, cols, rows)) {
      const length = slot.text.length + LEGEND_SPARE
      board.take(slot.col === 0 ? 0 : cols - length, slot.row, length)
    }
    sonar.letter(t, view, board)
  }

  const write = ({ cols, rows }: GridMetrics, now: number): void => {
    const plain = [...legendSlots({ count: shown.count, load: shown.load, idleSeconds: now - idleSince }, cols, rows), ...sonar.tags]
    const signature = JSON.stringify([sonar.quiet, plain.map(({ col, row, text }) => [col, row, text])])
    if (signature === written) return
    written = signature
    writeSlots(grid, sonar.quiet, plain)
  }

  const reset = (): void => {
    sonar = createSonar(LABELLED)
    census = NOBODY
    shown = census
    fed = null
    stillTick = -1
    lettered = ''
    written = ''
    drawn = ''
  }

  return {
    get isShown() {
      return since !== null
    },
    show(t, idle = t) {
      reset()
      since = t
      idleSince = Math.min(idle, t)
      sonar.set(t, { sweep: SWEEP_SECONDS, rings: RINGS, scale: true, echoes: [] })
    },
    hide() {
      reset()
      since = null
    },
    update(_t, processes) {
      if (since !== null) census = takeCensus(processes)
    },
    frame(t, view) {
      const { metrics } = view
      sized(metrics)
      still = view.still
      if (since === null) {
        if (written !== 'hidden') writeSlots(grid, [], [])
        written = 'hidden'
        if (strokes.count > 0) strokes.clear()
        return { grid, vectors: strokes }
      }
      let now = t
      if (still) {
        const tick = stillTicks(t, since)
        if (tick !== stillTick || (!sonar.isLit && census.count > 0)) {
          feed(t, metrics.cols)
          sonar.advance(t, still)
          drawn = ''
        }
        stillTick = tick
        now = since + tick * STILL_SECONDS
      } else {
        stillTick = -1
        feed(t, metrics.cols)
        sonar.advance(t, still)
      }
      const scene: SonarView = { scope: scopeOf(view.layout, metrics), metrics, still, tube: view.tube }
      const key = `${sonar.labelVersion}|${geometryKey(view)}`
      letter(t, scene, key)
      write(metrics, now)
      const picture = still ? `${key}|${stillTick}` : ''
      if (picture === '' || picture !== drawn) sonar.draw(t, scene, strokes.clear())
      drawn = picture
      return { grid, vectors: strokes }
    },
    painted() {
      sonar.painted()
    },
    nextChange(t) {
      if (since === null) return Number.POSITIVE_INFINITY
      if (!still) return t + 1 / FRAMES_PER_SECOND
      return since + (stillTicks(t, since) + 1) * STILL_SECONDS
    },
    get summary() {
      return since === null ? '' : summaryOf(census)
    },
  }
}
