/**
 * Tube curvature. The WGSL twin is `display_to_content` in gpu/crt-geometry.wgsl; keep both identical,
 * otherwise mouse selection drifts away from what is drawn.
 */
export interface Point {
  readonly x: number
  readonly y: number
}

/** Barrel strength at effect level "full". */
export const CURVATURE_FULL = 0.022
export const CURVATURE_SUBTLE = 0.011

/** How far a fully loaded machine pulls the sides of the picture in, at effect level "full". */
export const SAG_FULL = 0.008

/**
 * Maps a point on the glass (0..1 across the screen rect) to the point of the flat picture shown there.
 * The middle of each edge maps to itself; corners map outside 0..1, where only the bare raster glows.
 * A sagging supply voltage makes the whole picture a little smaller.
 */
export function displayToContent(point: Point, curvature: number, sag = 0): Point {
  const cx = point.x * 2 - 1
  const cy = point.y * 2 - 1
  return {
    x: (cx * (1 + curvature * cy * cy) * (1 + sag) + 1) / 2,
    y: (cy * (1 + curvature * cx * cx) * (1 + sag / 2) + 1) / 2,
  }
}
