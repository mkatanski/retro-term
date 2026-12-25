import type { RenderInput } from '../contracts/render'
import type { Renderer, RenderView } from '../gpu/renderer'
import { createBlinkClock } from './blink'
import { createFramePolicy } from './frame-policy'
import { createPictureMemory, isRestless } from './picture'

export interface PainterScene {
  readonly input: RenderInput
  readonly view: RenderView
  readonly headroom: number
  /** A transient of the signal or a lamp is running. */
  readonly animating: boolean
  /** See FrameDemand.calm. */
  readonly calm: boolean
}

export interface Painted {
  readonly drawn: boolean
  /** See FramePlan.next. */
  readonly next: number
}

export interface Painter {
  /** Draws the scene if that would make a difference. */
  paint(scene: PainterScene): Painted
  /** The next paint() draws, whatever has happened: the tube itself has changed. */
  repaint(): void
  /** Frames drawn so far, on all devices together. */
  readonly frames: number
}

/** How often to look at a running animation that cannot be drawn. */
const WITHOUT_PICTURE = 1 / 30
/** A picture that nothing else moves is drawn anew this often, so that old ghosts go and new ones come (TUBE-02). */
const BURN_IN_INTERVAL = 5

export function createPainter(renderer: () => Renderer | null): Painter {
  const policy = createFramePolicy()
  const memory = createPictureMemory()
  const blink = createBlinkClock()
  let used: Renderer | null = null
  let frames = 0
  let drawnAt = Number.NEGATIVE_INFINITY

  return {
    paint({ input, view, headroom, animating, calm }) {
      const { time, grid, cursor, settings, reducedMotion } = input
      const current = renderer()
      if (current === null) return { drawn: false, next: animating ? time + WITHOUT_PICTURE : Number.POSITIVE_INFINITY }
      if (current !== used) memory.forget()
      used = current

      const around = { layout: view.layout, dpr: view.dpr, headroom }
      const difference = memory.compare(input, around)
      const agesAt = settings.burnIn > 0 && settings.effects !== 'off' ? drawnAt + BURN_IN_INTERVAL : Number.POSITIVE_INFINITY
      const { draw, next } = policy.plan(time, {
        changed: difference === 'new',
        nudged: difference === 'nudged' || time >= agesAt,
        calm,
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
        drawnAt = time
      }
      return { drawn: draw, next: Math.min(next, draw && Number.isFinite(agesAt) ? time + BURN_IN_INTERVAL : agesAt) }
    },
    repaint: memory.forget,
    get frames() {
      return frames
    },
  }
}
