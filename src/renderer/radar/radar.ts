import type { ProcessInfo } from '@shared/ipc'
import type { ChassisLayout } from '../chassis/layout'
import { createCellGrid, type CellGrid } from '../contracts/cell-grid'
import type { VectorScene } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { Tube } from '../gpu/crt'
import { fadedLight, StrokeList } from '../gpu/pictures'
import { LABELLED, NOBODY, busiestFirst, summaryOf, takeCensus, type Census } from './census'
import { drawBeam, drawEcho, drawMark, drawScale, markRadius, pointAt } from './draw'
import { echoName } from './echo-name'
import { legendSlots, type Slot } from './legend'
import { bearingSlots, ringSlots, writeSlots } from './lettering'
import { createPlot, type Blip } from './plot'
import { scopeOf, type Scope } from './scope'
import { FRAMES_PER_SECOND, STILL_SECONDS, SWEEP_SECONDS, beamAngle, echoLight, stillTicks } from './sweep'
import { createBoard, placeTags, type Board, type PlacedTag, type Trace } from './tags'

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

/** Resting light of an echo between two passes of the beam. */
const REST = { labelled: 0.75, busy: 0.5, idle: 0.3 } as const
const STILL_LIFT = 0.25
const LEAST_LIGHT = 0.03
/** The most an echo may shine where a text stands in front of it. */
const BEHIND_TEXT = 0.12
const LEADER_LIGHT = 0.3
const MARK_LIGHT = 0.55
const LEGEND_SPARE = 6
/** A label can be read this long after it has gone, on the tube with the longest afterglow. */
const TRACE_SECONDS = 2

/** Cells for a name, by the width of the screen. */
const nameCells = (cols: number): number => (cols >= 100 ? 14 : cols >= 80 ? 12 : 10)

const tagText = ({ pid, reading }: Blip, cols: number): string => `${echoName(reading.name, nameCells(cols))} ${pid} ${Math.round(reading.cpu)}%`

const geometryKey = ({ layout, metrics }: RadarView): string =>
  [layout.screen.width, layout.screen.height, layout.scale, metrics.cols, metrics.rows, metrics.cellWidth, metrics.cellHeight, metrics.originX, metrics.originY].join()

interface Lettering {
  readonly key: string
  readonly geometry: string
  readonly board: Board
  readonly tags: readonly PlacedTag[]
  /** Labels that have gone or moved a moment ago. */
  readonly traces: readonly (Trace & { readonly until: number })[]
  readonly quiet: readonly Slot[]
}

export function createRadar(): Radar {
  const plot = createPlot()
  const strokes = new StrokeList()
  let grid = createCellGrid(0, 0)
  let since: number | null = null
  let idleSince = 0
  let census: Census = NOBODY
  /** What the picture shows: with a turning beam the latest, without one what was there at the last redraw. */
  let shown: { readonly version: number; readonly blips: readonly Blip[]; readonly census: Census } = { version: -1, blips: [], census: NOBODY }
  let still = false
  let stillTick = -1
  let lettering: Lettering | null = null
  let written = ''
  let drawn = ''
  /** When the beam was last drawn, and when it was last seen. */
  let beamAt = Number.NEGATIVE_INFINITY
  let struckAt = Number.NEGATIVE_INFINITY

  const sized = (metrics: GridMetrics): CellGrid => {
    if (grid.cols !== metrics.cols || grid.rows !== metrics.rows) {
      const { revision } = grid
      grid = createCellGrid(metrics.cols, metrics.rows)
      grid.revision = revision + 1
      written = ''
    }
    return grid
  }

  /** Labels for the busiest, and the texts that never move. */
  const letter = (view: RadarView, scope: Scope, t: number): Lettering => {
    const geometry = geometryKey(view)
    const key = `${shown.version}|${geometry}`
    if (lettering?.key === key) return lettering
    const { metrics } = view
    const board = createBoard(metrics.cols, metrics.rows)
    const quiet = [...ringSlots(scope, metrics), ...bearingSlots(scope, metrics)]
    for (const slot of quiet) board.take(slot.col, slot.row, slot.text.length)
    for (const slot of legendSlots({ count: 0, load: 0, idleSeconds: 0 }, metrics.cols, metrics.rows)) {
      // The figures of the legend grow and shrink: room for them is kept free towards the middle.
      const length = slot.text.length + LEGEND_SPARE
      board.take(slot.col === 0 ? 0 : metrics.cols - length, slot.row, length)
    }
    const busiest = shown.blips.filter((blip) => blip.busiest && blip.goneAt === null).sort((a, b) => busiestFirst(a.reading, b.reading)).slice(0, LABELLED)
    const before = lettering?.geometry === geometry ? lettering : null
    const traces = [
      ...before?.traces.filter(({ until }) => until > t) ?? [],
      ...before?.tags.map(({ id, col, row, text }) => ({ id, col, row, length: [...text].length, until: t + TRACE_SECONDS })) ?? [],
    ]
    const previous = new Map(lettering?.tags.map((tag) => [tag.id, tag.choice]))
    const wanted = busiest.map((blip) => ({ id: blip.pid, text: tagText(blip, metrics.cols), ...pointAt(scope, blip.bearing, blip.distance) }))
    const tags = placeTags(wanted, board, metrics, previous, traces)
    const stays = ({ id, col, row }: Trace): boolean => tags.some((tag) => tag.id === id && tag.col === col && tag.row === row)
    lettering = { key, geometry, board, quiet, tags, traces: traces.filter((trace) => !stays(trace)) }
    return lettering
  }

  const write = (view: RadarView, { tags, quiet }: Lettering, now: number): void => {
    const { metrics } = view
    const legend = legendSlots({ count: shown.census.count, load: shown.census.load, idleSeconds: now - idleSince }, metrics.cols, metrics.rows)
    const plain = [...legend, ...tags]
    const signature = JSON.stringify([quiet, plain.map(({ col, row, text }) => [col, row, text])])
    if (signature === written) return
    written = signature
    writeSlots(grid, quiet, plain)
  }

  const draw = (view: RadarView, scope: Scope, { board, tags }: Lettering, t: number, start: number): void => {
    const { metrics } = view
    strokes.clear()
    drawScale(strokes, scope)
    if (!view.still) {
      const speed = (2 * Math.PI) / SWEEP_SECONDS
      drawBeam(strokes, scope, beamAngle(t, start), (t - struckAt) * speed, (light, radians) => fadedLight(light, radians / speed, view.tube))
    }
    beamAt = t
    const isBehindText = (x: number, y: number): boolean =>
      board.isText(Math.floor((x - metrics.originX) / metrics.cellWidth), Math.floor((y - metrics.originY) / metrics.cellHeight))
    const labelled = new Map(tags.map((tag) => [tag.id, tag]))
    for (const blip of shown.blips) {
      const tag = labelled.get(blip.pid)
      const rest = blip.busiest ? REST.labelled : blip.reading.cpu >= 1 ? REST.busy : REST.idle
      const light = view.still ? rest + STILL_LIFT : echoLight(t - blip.struckAt, rest, blip.goneAt === null ? 0 : t - blip.goneAt)
      if (light < LEAST_LIGHT) continue
      const centre = pointAt(scope, blip.bearing, blip.distance)
      const covered = tag === undefined && isBehindText(centre.x, centre.y)
      drawEcho(strokes, scope, blip.bearing, blip.distance, blip.size, covered ? Math.min(light, BEHIND_TEXT) : light)
      if (tag === undefined) continue
      const radius = markRadius(scope, blip.size)
      drawMark(strokes, centre, radius, { width: Math.max(1, scope.unit), light: MARK_LIGHT })
      const right = tag.col * metrics.cellWidth + metrics.originX > centre.x
      const endX = metrics.originX + (right ? tag.col - 0.35 : tag.col + [...tag.text].length + 0.35) * metrics.cellWidth
      const endY = metrics.originY + (tag.row + 0.5) * metrics.cellHeight
      const length = Math.hypot(endX - centre.x, endY - centre.y)
      if (length <= radius + 2 * scope.unit) continue
      const [dx, dy] = [(endX - centre.x) / length, (endY - centre.y) / length]
      strokes.line(centre.x + dx * radius, centre.y + dy * radius, endX, endY, { width: Math.max(1, scope.unit), light: LEADER_LIGHT })
    }
  }

  const reset = (): void => {
    plot.clear()
    census = NOBODY
    shown = { version: -1, blips: [], census }
    lettering = null
    stillTick = -1
    written = ''
    drawn = ''
    beamAt = Number.NEGATIVE_INFINITY
    struckAt = beamAt
  }

  return {
    get isShown() {
      return since !== null
    },
    show(t, idle = t) {
      reset()
      since = t
      idleSince = Math.min(idle, t)
    },
    hide() {
      reset()
      since = null
    },
    update(t, processes) {
      if (since === null) return
      census = takeCensus(processes)
      plot.update(t, census)
    },
    frame(t, view) {
      sized(view.metrics)
      still = view.still
      if (since === null) {
        if (written !== 'hidden') writeSlots(grid, [], [])
        written = 'hidden'
        if (strokes.count > 0) strokes.clear()
        return { grid, vectors: strokes }
      }
      let now = t
      if (view.still) {
        const tick = stillTicks(t, since)
        const first = plot.blips.length === 0 && plot.waiting > 0
        if (tick !== stillTick || first) {
          plot.redraw(t)
          shown = { version: plot.version, blips: plot.blips, census }
          drawn = ''
        }
        stillTick = tick
        now = since + tick * STILL_SECONDS
      } else {
        stillTick = -1
        plot.sweep(t, since)
        shown = { version: plot.version, blips: plot.blips, census }
      }
      const scope = scopeOf(view.layout, view.metrics)
      const letters = letter(view, scope, t)
      write(view, letters, now)
      const key = view.still ? `${letters.key}|${stillTick}` : ''
      if (key === '' || key !== drawn) draw(view, scope, letters, t, since)
      drawn = key
      return { grid, vectors: strokes }
    },
    painted() {
      struckAt = beamAt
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
