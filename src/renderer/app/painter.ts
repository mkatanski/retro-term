import type { RenderInput } from '../contracts/render'
import type { Renderer } from '../gpu/renderer'
import { createBlinkClock } from './blink'
import { createFramePolicy } from './frame-policy'
import { createPictureMemory, isRestless } from './picture'
import type { View } from './view'

export interface PainterScene {
  readonly input: RenderInput
  readonly view: View
  readonly headroom: number
  /** A transient of the signal or a lamp is running. */
  readonly animating: boolean
}

export interface Painted {
  readonly drawn: boolean
  /** See FramePlan.next. */
  readonly next: number
}

export interface Painter {
  /** Draws the scene if that would make a difference. */
  paint(scene: PainterScene): Painted
  /** Frames drawn so far, on all devices together. */
  readonly frames: number
}

/** How often to look at a running animation that cannot be drawn. */
const WITHOUT_PICTURE = 1 / 30

export function createPainter(renderer: () => Renderer | null): Painter {
  const policy = createFramePolicy()
  const memory = createPictureMemory()
  const blink = createBlinkClock()
  let used: Renderer | null = null
  let frames = 0

  return {
    paint({ input, view, headroom, animating }) {
      const { time, grid, cursor, settings, reducedMotion } = input
      const current = renderer()
      if (current === null) return { drawn: false, next: animating ? time + WITHOUT_PICTURE : Number.POSITIVE_INFINITY }
      if (current !== used) memory.forget()
      used = current

      const around = { layout: view.layout, dpr: view.dpr, headroom }
      const { draw, next } = policy.plan(time, {
        changed: memory.isNew(input, around),
        animating,
        restless: isRestless(settings, reducedMotion),
        fading: settings.effects !== 'off',
        nextBlink: blink.next(time, grid, cursor, reducedMotion),
      })
      if (draw) {
        current.setView(view)
        current.setHeadroom(headroom)
        current.draw(input)
        memory.remember(input, around)
        frames += 1
      }
      return { drawn: draw, next }
    },
    get frames() {
      return frames
    },
  }
}
