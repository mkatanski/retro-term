import { TEXT_INSET, type ChassisLayout } from '../chassis/layout'
import type { VectorScene } from '../contracts/pictures'
import { StrokeList } from '../gpu/pictures'

/** From nothing to its full light, and back: slow enough to be no flash (NFR-08). */
export const FADE_SECONDS = 0.3
const LIGHT = 1
/** All of these are reference px. */
const WIDTH = 13
const BODY_HEIGHT = 10
const SHACKLE_RADIUS = 4
const SHACKLE_LEGS = 3
const SHACKLE_LINE = 2
const BODY_LINE = 4
const BELOW_FIRST_ROW = 3
/** On a smaller chassis it would be a blot. */
const LEAST_SCALE = 0.8

/** A small padlock beside the text while secure keyboard entry is on (SEC-02). */
export interface SecureSign {
  /** What the screen draws, with the sign when there is one. */
  draw(scene: VectorScene | null, isOn: boolean, layout: ChassisLayout, t: number): VectorScene | null
  /** Its light is changing. */
  isMoving(t: number): boolean
}

/** In the margin right of the first row, which has room for it in every form of the monitor. */
function drawLock(list: StrokeList, { screen, scale }: ChassisLayout, light: number): void {
  const s = Math.max(scale, LEAST_SCALE)
  const cx = screen.width - (TEXT_INSET * scale) / 2
  const top = TEXT_INSET * scale + BELOW_FIRST_ROW * s
  const shackle = { width: SHACKLE_LINE * s, light }
  const shoulder = top + (SHACKLE_RADIUS + SHACKLE_LINE / 2) * s
  const body = shoulder + SHACKLE_LEGS * s
  const radius = SHACKLE_RADIUS * s
  for (const side of [-1, 1]) {
    // In two halves: such a small arc would have corners.
    list.arc(cx, shoulder, radius, 0, (side * Math.PI) / 2, shackle).line(cx + side * radius, shoulder, cx + side * radius, body, shackle)
  }
  const pen = { width: BODY_LINE * s, light }
  const reach = ((WIDTH - BODY_LINE) / 2) * s
  for (const y of [BODY_LINE / 2, BODY_HEIGHT / 2, BODY_HEIGHT - BODY_LINE / 2]) list.line(cx - reach, body + y * s, cx + reach, body + y * s, pen)
}

export function createSecureSign(): SecureSign {
  const list = new StrokeList()
  let wasOn = false
  let turned = { share: 0, at: Number.NEGATIVE_INFINITY }
  /** What the list was made of. */
  let drawn: readonly unknown[] = []

  const shareAt = (t: number): number => {
    const change = (t - turned.at) / FADE_SECONDS
    return Math.min(1, Math.max(0, turned.share + (wasOn ? change : -change)))
  }

  return {
    draw(scene, isOn, layout, t) {
      if (isOn !== wasOn) {
        turned = { share: shareAt(t), at: t }
        wasOn = isOn
      }
      const share = shareAt(t)
      if (share === 0 && !isOn) return scene
      const parts = [scene, scene?.revision, layout, share]
      if (parts.some((part, index) => part !== drawn[index])) {
        drawn = parts
        list.clear()
        if (scene !== null) list.add(scene)
        drawLock(list, layout, share * LIGHT)
      }
      return list
    },
    isMoving: (t) => shareAt(t) !== (wasOn ? 1 : 0),
  }
}
