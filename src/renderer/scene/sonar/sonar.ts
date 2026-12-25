import type { SonarEcho, SonarElement } from '@shared/api'
import type { GridMetrics } from '../../contracts/render'
import type { Tube } from '../../gpu/crt'
import { fadedLight } from '../../gpu/pictures'
import { TURN } from '../curve'
import { textCells } from '../letters'
import type { Slot } from '../slot'
import type { Strokes } from '../strokes'
import { drawBeam, drawEcho, drawMark, drawScale, markRadius, pointAt } from './draw'
import { bearingSlots, ringSlots } from './lettering'
import { createPlot, type Blip } from './plot'
import type { Scope } from './scope'
import { atSpeed, beamAngle, echoLight, type Turning } from './sweep'
import { placeTags, type Board, type PlacedTag, type Trace } from './tags'

/** What a sonar shows; a SonarElement is one. */
export type SonarPicture = Pick<SonarElement, 'sweep' | 'rings' | 'scale' | 'echoes'>

export interface SonarView {
  readonly scope: Scope
  readonly metrics: GridMetrics
  /** Reduced motion or no effects: no beam, and echoes change as soon as they are told to. */
  readonly still: boolean
  /** Its afterglow decides how the light behind the beam fades. */
  readonly tube: Tube
}

/** A turning beam and the echoes it strikes. A program's sonar and the radar of the processes are both one of these. */
export interface Sonar {
  /** There are echoes on the scope. */
  readonly isLit: boolean
  /** Its texts may have to change when this grows. */
  readonly labelVersion: number
  /** The numbers of its scale, and the labels of its echoes, as letter() has placed them. */
  readonly quiet: readonly Slot[]
  readonly tags: readonly Slot[]
  set(t: number, picture: SonarPicture): void
  /** Lets the beam strike what it has passed. Call it before letter() and draw(). */
  advance(t: number, still: boolean): void
  /** Finds room for its texts on the board, which must hold every other text by now, and takes it. */
  letter(t: number, view: SonarView, board: Board): void
  draw(t: number, view: SonarView, strokes: Strokes): void
  /** The last frame has got to the tube. One that has not left no light, so the next beam reaches back over its part, too. */
  painted(): void
}

const STILL_LIFT = 0.25
const LEAST_LIGHT = 0.03
/** The most an echo may shine where a text stands in front of it. */
const BEHIND_TEXT = 0.12
const LEADER_LIGHT = 0.3
const MARK_LIGHT = 0.55
/** A label can be read this long after it has gone, on the tube with the longest afterglow. */
const TRACE_SECONDS = 2
/** More labels than this are not even tried (NFR-09). */
export const MOST_LABELS = 48
/** Labels that have just gone are remembered up to this many, the latest. */
const MOST_TRACES = 96

const NO_ECHOES: readonly SonarEcho[] = []

const geometryKey = ({ scope, metrics }: SonarView): string =>
  [scope.cx, scope.cy, scope.radius, metrics.cols, metrics.rows, metrics.cellWidth, metrics.cellHeight, metrics.originX, metrics.originY].join()

interface Lettering {
  readonly geometry: string
  readonly board: Board
  readonly quiet: readonly Slot[]
  readonly tags: readonly PlacedTag[]
  readonly tagOf: ReadonlyMap<string, PlacedTag>
  /** Labels that have gone or moved a moment ago. */
  readonly traces: readonly (Trace & { readonly until: number })[]
}

/** Its beam starts straight up when set() first gives it a speed. */
export function createSonar(mostLabels = MOST_LABELS): Sonar {
  const plot = createPlot()
  let picture: SonarPicture = { sweep: 0, rings: [], scale: false, echoes: NO_ECHOES }
  let turning: Turning = { since: 0, sweep: 0 }
  let scaleVersion = 0
  let lettering: Lettering | null = null
  /** When the beam was last drawn, and when it was last seen. */
  let beamAt = Number.NEGATIVE_INFINITY
  let struckAt = Number.NEGATIVE_INFINITY

  const labelled = (): Blip[] =>
    plot.blips.filter(({ echo, goneAt }) => echo.label !== '' && goneAt === null).sort((a, b) => a.rank - b.rank).slice(0, mostLabels)

  const leader = (strokes: Strokes, { scope, metrics }: SonarView, tag: PlacedTag, radius: number): void => {
    const right = tag.col * metrics.cellWidth + metrics.originX > tag.x
    const endX = metrics.originX + (right ? tag.col - 0.35 : tag.col + textCells(tag.text) + 0.35) * metrics.cellWidth
    const endY = metrics.originY + (tag.row + 0.5) * metrics.cellHeight
    const length = Math.hypot(endX - tag.x, endY - tag.y)
    if (length <= radius + 2 * scope.unit) return
    const [dx, dy] = [(endX - tag.x) / length, (endY - tag.y) / length]
    strokes.line(tag.x + dx * radius, tag.y + dy * radius, endX, endY, { width: Math.max(1, scope.unit), light: LEADER_LIGHT })
  }

  return {
    get isLit() {
      return plot.blips.length > 0
    },
    get labelVersion() {
      return plot.labelVersion + scaleVersion
    },
    get quiet() {
      return lettering?.quiet ?? []
    },
    get tags() {
      return lettering?.tags ?? []
    },
    set(t, next) {
      const { sweep } = next
      if (sweep !== turning.sweep) turning = sweep > 0 && turning.sweep > 0 ? atSpeed(t, turning, sweep) : { since: t, sweep }
      if (next.echoes !== picture.echoes) plot.update(t, next.echoes)
      scaleVersion += 1
      picture = next
    },
    advance(t, still) {
      if (still || turning.sweep === 0) plot.redraw(t)
      else plot.sweep(t, turning)
    },
    letter(t, view, board) {
      const { scope, metrics } = view
      const geometry = geometryKey(view)
      const quiet = [...ringSlots(scope, metrics, picture.rings), ...(picture.scale ? bearingSlots(scope, metrics) : [])]
        .filter(({ col, row, text }) => board.isFree(col, row, textCells(text)))
      for (const { col, row, text } of quiet) board.take(col, row, textCells(text))
      const before = lettering?.geometry === geometry ? lettering : null
      const traces = [
        ...before?.traces.filter(({ until }) => until > t) ?? [],
        ...before?.tags.map(({ id, col, row, text }) => ({ id, col, row, length: textCells(text), until: t + TRACE_SECONDS })) ?? [],
      ]
      const previous = new Map(lettering?.tags.map((tag) => [tag.id, tag.choice]))
      const wanted = labelled().map(({ echo, bearing }) => ({ id: echo.id, text: echo.label, ...pointAt(scope, bearing, echo.distance) }))
      const tags = placeTags(wanted, board, metrics, previous, traces)
      const tagOf = new Map(tags.map((tag) => [tag.id, tag]))
      const stays = ({ id, col, row }: Trace): boolean => {
        const tag = tagOf.get(id)
        return tag?.col === col && tag.row === row
      }
      lettering = { geometry, board, quiet, tags, tagOf, traces: traces.filter((trace) => !stays(trace)).slice(-MOST_TRACES) }
    },
    draw(t, view, strokes) {
      const { scope, metrics, still, tube } = view
      drawScale(strokes, scope, picture.rings, picture.scale)
      const isTurning = !still && turning.sweep > 0
      if (isTurning) {
        const speed = TURN / turning.sweep
        drawBeam(strokes, scope, beamAngle(t, turning), (t - struckAt) * speed, (light, radians) => fadedLight(light, radians / speed, tube))
        beamAt = t
      }
      const isBehindText = (x: number, y: number): boolean =>
        lettering?.board.isText(Math.floor((x - metrics.originX) / metrics.cellWidth), Math.floor((y - metrics.originY) / metrics.cellHeight)) ?? false
      for (const { echo, bearing, struckAt: at, goneAt } of plot.blips) {
        const light = isTurning ? echoLight(t - at, echo.light, goneAt === null ? 0 : t - goneAt) : echo.light + STILL_LIFT
        if (light < LEAST_LIGHT) continue
        const tag = lettering?.tagOf.get(echo.id)
        const centre = pointAt(scope, bearing, echo.distance)
        const covered = tag === undefined && isBehindText(centre.x, centre.y)
        drawEcho(strokes, scope, bearing, echo.distance, echo.size, covered ? Math.min(light, BEHIND_TEXT) : light)
        if (tag === undefined) continue
        const radius = markRadius(scope, echo.size)
        drawMark(strokes, centre, radius, { width: Math.max(1, scope.unit), light: MARK_LIGHT })
        leader(strokes, view, tag, radius)
      }
    },
    painted() {
      struckAt = beamAt
    },
  }
}
