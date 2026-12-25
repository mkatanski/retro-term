/** Full rate for this long after the last change of the picture. */
const ACTIVE_SECONDS = 2
const IDLE_INTERVAL = 1 / 30
/** By then the weakest phosphor has lost its afterglow, whatever was on the screen. */
const FADE_SECONDS = 3
/** Enough for the cursor to go dark (CRT-05), and short enough for a rest between two blinks. */
const BLINK_FADE_SECONDS = 0.4

/** What the picture needs at one moment. */
export interface FrameDemand {
  /** It differs from the last one drawn. */
  readonly changed: boolean
  /** It differs only in what the machine does to it: one frame, and no more follow. */
  readonly nudged: boolean
  /** Nobody does anything: what changes, such as the beam of the radar, keeps to the idle rate. */
  readonly calm: boolean
  /** A transient is running: power, glitch, flash, a lamp going out. */
  readonly animating: boolean
  /** It moves of its own accord for as long as it is shown: snow, flicker, the hum bar. */
  readonly restless: boolean
  /** Whatever changes leaves an afterglow. */
  readonly fading: boolean
  /** Seconds, on the clock of plan(); Infinity when nothing blinks. */
  readonly nextBlink: number
}

export interface FramePlan {
  readonly draw: boolean
  /** When to look again: the given time means the next frame, Infinity means not before something happens. */
  readonly next: number
}

export interface FramePolicy {
  plan(t: number, demand: FrameDemand): FramePlan
}

/** Decides which frames are worth drawing (NFR-03). */
export function createFramePolicy(): FramePolicy {
  let changedAt = Number.NEGATIVE_INFINITY
  let activeAt = Number.NEGATIVE_INFINITY
  let blinkAt = Number.POSITIVE_INFINITY
  let blinkedAt = Number.NEGATIVE_INFINITY
  /** Idle frames keep to a fixed beat, so that a display of any rate stays below the limit on average. */
  let idleAt = Number.NEGATIVE_INFINITY

  return {
    plan(t, { changed, nudged, calm, animating, restless, fading, nextBlink }) {
      const blinks = t >= blinkAt
      if (changed) changedAt = t
      if (blinks) blinkedAt = t
      if ((changed && !calm) || animating) activeAt = t
      const moving = restless || (fading && (t - changedAt < FADE_SECONDS || t - blinkedAt < BLINK_FADE_SECONDS))
      const waits = changed && calm
      const busy = animating || (moving && !calm && t - activeAt < ACTIVE_SECONDS)
      const draw = (changed && !calm) || nudged || busy || ((moving || waits) && t >= idleAt) || blinks
      blinkAt = nextBlink
      const onBeat = !busy && t >= idleAt && t - idleAt < IDLE_INTERVAL
      if (draw) idleAt = (onBeat ? idleAt : t) + IDLE_INTERVAL
      return { draw, next: busy ? t : Math.min(moving || (waits && !draw) ? idleAt : Number.POSITIVE_INFINITY, nextBlink) }
    },
  }
}
