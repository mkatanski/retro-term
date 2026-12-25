import type { Rect } from '../layout'

/** Along the border of the window the mouse resizes it, and dragging the window must not get in its way (APP-13). */
const BORDER = 4

/** The body minus its border and the glass, as four strips, so that no drag region ever lies under or over the screen. */
export function dragRects(whole: Rect, screen: Rect): readonly [Rect, Rect, Rect, Rect] {
  const body: Rect = { x: whole.x + BORDER, y: whole.y + BORDER, width: whole.width - 2 * BORDER, height: whole.height - 2 * BORDER }
  const screenRight = screen.x + screen.width
  const screenBottom = screen.y + screen.height
  return [
    { x: body.x, y: body.y, width: body.width, height: screen.y - body.y },
    { x: body.x, y: screenBottom, width: body.width, height: body.y + body.height - screenBottom },
    { x: body.x, y: screen.y, width: screen.x - body.x, height: screen.height },
    { x: screenRight, y: screen.y, width: body.x + body.width - screenRight, height: screen.height },
  ]
}
