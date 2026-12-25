import type { Pen } from '../gpu/pictures'

/** Whatever takes lines, such as a StrokeList. CSS px from the top-left corner of the screen. */
export interface Strokes {
  line(x0: number, y0: number, x1: number, y1: number, pen: Pen): unknown
}
