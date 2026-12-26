import type { GridMetrics } from '../contracts/render'
import type { Exhibit, PictureRequest, Piece } from './placed'

/** A picture and the parts of it that are to be seen. */
export interface Aspect extends Pick<PictureRequest, 'image' | 'source'> {
  /** None as long as it is not decoded. */
  readonly pieces: readonly Piece[]
}

/** A picture in its place on the screen. */
export interface Sight {
  readonly exhibit: Exhibit
  /** Cell of the screen that the pieces are counted from. */
  readonly col: number
  readonly row: number
  /** Rows of it that are on the screen, and the share of it above that. */
  readonly rowsInView: number
  readonly hidden: number
  readonly own: Aspect
  /** What stands there until `own` can be shown. */
  readonly standIn: Aspect | null
  /** `own` is shown from now on. */
  readonly takeOver: () => void
}

/** Something that has pictures on the screen. */
export interface Gallery {
  /** What is to be seen at `t`, in the order in which it was put there. */
  sights(t: number, metrics: GridMetrics): readonly Sight[]
}
