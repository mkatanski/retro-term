import type { Scene, SceneUpdate } from '@shared/api'
import type { CellGrid } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import type { Tube } from '../gpu/crt'
import { isLit, nextEdge } from './blink'
import type { Brush } from './brush'
import { createCast } from './cast'
import type { CellCover } from './cell-cover'
import { glowing, writeRun, type CellArea, type GlowingRun, type Run } from './letters'
import type { Part, PartView } from './parts/part'
import { createBoard, type Board } from './sonar/tags'
import { spaceOf, type Space } from './space'

/** How the screen looks at which the scenes of one program are shown. The same object for as long as nothing about it changes. */
export interface Look {
  readonly metrics: GridMetrics
  /** The cells that they must not leave; null for the whole screen. */
  readonly part: CellArea | null
  readonly scale: number
  readonly still: boolean
  readonly tube: Tube
}

/** One frame on its way through all scenes of one program. */
export interface Round {
  readonly t: number
  readonly look: Look
  readonly brush: Brush
  /** Elements that are drawn at most, of all these scenes together, and how many have been. */
  readonly most: number
  drawn: number
  /** Cells of text that they may still take. */
  letters: number
  /** Something did not fit: nothing else is drawn of these scenes. */
  isFull: boolean
  /** Something will look different a moment later. */
  isMoving: boolean
  /** When something blinks next. */
  edge: number
}

export interface ShownScene {
  /** Grows whenever its texts have to be written again. */
  readonly textVersion: number
  show(scene: Scene, t: number): void
  /** See Cast. */
  update(update: SceneUpdate, t: number): string | null
  /** Draws its elements up to the first that does not fit, and places their texts. */
  draw(round: Round): void
  /** Instead of draw() while nobody can tell where it belongs: nothing of it is on the screen. */
  leave(): void
  /** Tells which cells of the terminal it hides for its program, and how bright its texts are. */
  cover(cells: CellCover, owner: number): void
  write(grid: CellGrid, isHeld?: (cell: number) => boolean): void
  painted(): void
}

interface Lettering {
  readonly look: Look
  readonly version: number
  readonly board: Board
  /** By the place of the element; null for one whose turn has not come. */
  readonly runs: (readonly GlowingRun[] | null)[]
}

const NO_BOARD = createBoard(0, 0)

/** The cells beside the area are marked, so that labels stay inside. */
function boardOf({ cells }: Space, { cols, rows }: GridMetrics): Board {
  const board = createBoard(cols, rows)
  for (let row = 0; row < rows; row += 1) {
    const isBeside = row < cells.top || row >= cells.bottom
    for (let col = 0; col < cols; col += 1) if (isBeside || col < cells.left || col >= cells.right) board.mark(col, row)
  }
  return board
}

const isSonar = ({ element }: Part): boolean => element.type === 'sonar'
const cellsOf = (runs: readonly Run[]): number => runs.reduce((sum, { cells }) => sum + cells.length, 0)

export function createShownScene(first: Scene, t: number): ShownScene {
  const cast = createCast()
  let scene = first
  let seen: { readonly look: Look; readonly view: PartView } | null = null
  let lettering: Lettering | null = null
  /** The places of the elements that are on the screen, but for those that are dark because they blink. */
  let lit: readonly number[] = []
  /** What was drawn and has not got to the tube yet. */
  let fresh: readonly Part[] = []
  let textVersion = 0

  const viewOf = (look: Look): PartView => {
    if (seen?.look !== look) {
      const { metrics, scale, still, tube, part } = look
      seen = { look, view: { space: spaceOf(scene.area, scene.view, metrics, part), metrics, still, tube, unit: scale } }
    }
    return seen.view
  }

  const place = (part: Part, now: number, view: PartView, board: Board): readonly GlowingRun[] =>
    part.letter(now, view, board).map(glowing)

  /**
   * Places the texts that can be seen, but not those of the sonars, which have to make do with the room that is left.
   * Beyond `most` cells they would not be shown anyway.
   */
  const letter = (now: number, look: Look, view: PartView, seen: readonly boolean[], most: number): Lettering => {
    const version = cast.parts.reduce((sum, { letterVersion }) => sum + letterVersion, 0)
    if (lettering?.look === look && lettering.version === version) return lettering
    const board = cast.parts.some(isSonar) ? boardOf(view.space, look.metrics) : NO_BOARD
    textVersion += 1
    let cells = 0
    const runs = cast.parts.map((part, index) => {
      if (isSonar(part) || seen[index] !== true || cells > most) return null
      const placed = place(part, now, view, board)
      cells += cellsOf(placed)
      return placed
    })
    lettering = { look, version, board, runs }
    return lettering
  }

  const litRuns = (): readonly GlowingRun[] => lit.flatMap((index) => lettering?.runs[index] ?? [])

  cast.show(first.elements, t)
  return {
    get textVersion() {
      return textVersion
    },
    show(next, now) {
      scene = next
      cast.show(next.elements, now)
      seen = null
      lettering = null
    },
    update(update, now) {
      const problem = cast.update(update, now)
      if (problem === null) lettering = null
      return problem
    },
    draw(round) {
      const { t: now, look, brush } = round
      const view = viewOf(look)
      if (round.isFull || view.space.isEmpty) {
        if (lit.length > 0) textVersion += 1
        lit = []
        return
      }
      const seen: boolean[] = []
      let steps = 0
      for (const part of cast.parts.slice(0, round.most - round.drawn)) {
        const isSeen = part.isSeen(now, view)
        if (isSeen) steps += part.steps
        if (steps > brush.room) break
        if (isSeen) part.advance(now, view)
        seen.push(isSeen)
      }
      const { runs, board } = letter(now, look, view, seen, round.letters)
      const shown: number[] = []
      brush.clipTo(view.space, view.space.walls)
      for (const [index, part] of cast.parts.slice(0, seen.length).entries()) {
        const mark = brush.mark()
        const isSeen = seen[index] === true
        const { blink } = part.element
        const isOn = look.still || blink === 0 || isLit(now, blink)
        let [letters, moves] = [0, false]
        if (brush.spend(1 + (isSeen ? part.steps + (runs[index] == null ? part.letterSteps : 0) : 0)) && isSeen) {
          letters = cellsOf(runs[index] ??= place(part, now, view, board))
          moves = isOn && part.draw(now, view, brush)
        }
        if (brush.isFull || letters > round.letters) {
          brush.backTo(mark)
          round.isFull = true
          break
        }
        round.drawn += 1
        if (!isSeen) continue
        round.letters -= letters
        round.isMoving ||= moves
        if (!look.still && blink > 0) round.edge = Math.min(round.edge, nextEdge(now, blink))
        if (isOn) shown.push(index)
      }
      if (seen.length < cast.parts.length) round.isFull = true
      fresh = shown.flatMap((index) => cast.parts[index] ?? [])
      if (shown.length !== lit.length || shown.some((index, at) => index !== lit[at])) textVersion += 1
      lit = shown
    },
    leave() {
      if (seen !== null) textVersion += 1
      seen = null
      lettering = null
      lit = []
      fresh = []
    },
    cover(cells, owner) {
      if (seen === null) return
      const { cells: bounds } = seen.view.space
      if (scene.opaque) cells.hide(bounds, owner)
      for (const run of litRuns()) cells.write(run, bounds, owner)
    },
    write(grid, isHeld) {
      if (seen === null) return
      for (const run of litRuns()) writeRun(grid, run, seen.view.space.cells, isHeld)
    },
    painted() {
      for (const part of fresh) part.painted()
      fresh = []
    },
  }
}
