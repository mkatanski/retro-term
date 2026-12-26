import type { ChassisLayout, Drawer, Rect, Size } from '../layout'

export const DRAWER_FLOATS = 12
export const DRAWER_BYTES = DRAWER_FLOATS * 4

/** How far its shadow can be seen, reference px. */
const SHADOW_RANGE = 60

/** Where the drawer is while it comes out, `out` 0..1, in whole device px: nothing in it may be blurred. */
export function drawerPlace({ place, panel }: Drawer, dpr: number, out: number): Rect {
  const height = Math.round(panel.window.height * dpr)
  const bottom = Math.round((place.y + place.height) * dpr)
  return { x: Math.round(place.x * dpr), y: bottom - Math.round(height * out), width: Math.round(panel.window.width * dpr), height }
}

/** The part of the canvas that the drawer and its shadow can change; null for none. */
export function drawerRegion(layout: ChassisLayout, drawer: Drawer, dpr: number, out: number, canvas: Size): Rect | null {
  const { x, y, width } = drawerPlace(drawer, dpr, out)
  const range = Math.ceil(SHADOW_RANGE * layout.scale * dpr)
  const [left, top] = [Math.max(0, x - range), Math.max(0, y - range)]
  const right = Math.min(canvas.width, x + width + range)
  return right > left && canvas.height > top ? { x: left, y: top, width: right - left, height: canvas.height - top } : null
}

/** Writes the `Drawer` struct of drawer.wgsl. */
export function packDrawer(target: Float32Array, { body, scale }: ChassisLayout, drawer: Drawer, dpr: number, out: number): void {
  if (target.length !== DRAWER_FLOATS) throw new Error(`The drawer uniform needs ${DRAWER_FLOATS} floats, got ${target.length}`)
  const { x, y, width, height } = drawerPlace(drawer, dpr, out)
  target.set([
    x, y, width, height,
    body.x * dpr, body.y * dpr, body.width * dpr, body.height * dpr,
    body.radius * dpr, drawer.panel.body.radius * dpr, scale * dpr, out,
  ])
}
