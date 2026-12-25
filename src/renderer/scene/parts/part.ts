import type { SceneElement } from '@shared/api'
import type { GridMetrics } from '../../contracts/render'
import type { Tube } from '../../gpu/crt'
import type { Brush } from '../brush'
import type { Run } from '../letters'
import type { Board } from '../sonar/tags'
import type { Space } from '../space'

export interface PartView {
  /** The same object for as long as the scene stays where it is. */
  readonly space: Space
  readonly metrics: GridMetrics
  /** Nothing may move by itself. */
  readonly still: boolean
  readonly tube: Tube
  /** Reference px in CSS px: pens are multiples of it. */
  readonly unit: number
}

/** An element of a scene that is shown, with what it remembers from one frame to the next. */
export interface Part {
  readonly element: SceneElement
  /** Its texts have to be placed anew when this grows. */
  readonly letterVersion: number
  /** Turns into another element of its type and keeps what moves. False when it cannot. */
  become(next: SceneElement, t: number): boolean
  /** Takes new values; false when it is no chart. */
  push(values: readonly number[], t: number): boolean
  /** What a frame goes through for it besides its strokes, such as echoes; worth so many of them (NFR-09). */
  readonly steps: number
  /** The same for placing its texts. */
  readonly letterSteps: number
  /** Whether anything of it can be on the screen, now or when it has turned. Nothing else is asked of one that cannot. */
  isSeen(t: number, view: PartView): boolean
  /** Before letter() and draw() of a frame. */
  advance(t: number, view: PartView): void
  /** Places its texts and takes their cells on the board. */
  letter(t: number, view: PartView, board: Board): readonly Run[]
  /** Draws its lines, and says whether they would look different a moment later. */
  draw(t: number, view: PartView, brush: Brush): boolean
  /** The last frame has got to the tube. */
  painted(): void
}

const NO_RUNS: readonly Run[] = []

/** What an element does that has neither text nor memory. */
export const PLAIN_PART: Omit<Part, 'element' | 'become' | 'draw' | 'isSeen'> = {
  letterVersion: 0,
  steps: 0,
  letterSteps: 0,
  push: () => false,
  advance: () => undefined,
  letter: () => NO_RUNS,
  painted: () => undefined,
}
