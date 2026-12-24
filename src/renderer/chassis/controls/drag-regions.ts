import type { Rect } from '../layout'

/** The body minus the glass, as four strips, so that no drag region ever lies under or over the screen. */
export function dragRects(body: Rect, screen: Rect): readonly [Rect, Rect, Rect, Rect] {
  const screenRight = screen.x + screen.width
  const screenBottom = screen.y + screen.height
  return [
    { x: body.x, y: body.y, width: body.width, height: screen.y - body.y },
    { x: body.x, y: screenBottom, width: body.width, height: body.y + body.height - screenBottom },
    { x: body.x, y: screen.y, width: screen.x - body.x, height: screen.height },
    { x: screenRight, y: screen.y, width: body.x + body.width - screenRight, height: screen.height },
  ]
}
