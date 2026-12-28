/**
 * Numbers per stroke in VectorScene.strokes: x0, y0, x1, y1, width, light, own, unused. `own`: so much of the width no other
 * line of the same surface covers, 0 for all of it. It is not drawn, but tells how much of the screen the lines light up.
 */
export const STROKE_FLOATS = 8

/**
 * Lines the beam draws besides the text, with round ends. Geometry is in CSS px from the top-left corner of the screen
 * rect, like GridMetrics; a stroke of no length is a dot. `light` 1 has the colour of default text, less is dimmer,
 * up to 2 drifts to the hot colour. Where strokes meet or cross text, the brightest one shows.
 */
export interface VectorScene {
  readonly strokes: Float32Array
  /** Strokes in use, from the start of the array. */
  readonly count: number
  /** Changes whenever the strokes do. */
  readonly revision: number
}

/** A part of the screen, CSS px from the top-left corner of the screen rect. */
export interface ScreenArea {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Something that stands in front of the images. */
export interface Plate extends ScreenArea {
  /** Share of their light that comes through, 0..1; without it none does. */
  readonly light?: number
}

/** A part of a picture, in shares of its size: 0..1 both ways. */
export interface PicturePart {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A picture on the screen, e.g. a photo a program printed. */
export interface ScreenImage {
  /** The same id always means the same pixels. */
  readonly id: number
  readonly source: ImageBitmap
  /** What of the source is shown, all of it unless given. Nothing beside it may shine in at the edges. */
  readonly part?: PicturePart
  /** CSS px from the top-left corner of the screen rect. May reach beyond it. */
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** Share of what is shown here that the beam has drawn, from the top, 0..1; its last line glows while this is below 1. */
  readonly revealed: number
}
