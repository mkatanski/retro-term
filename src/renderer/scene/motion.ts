/** What moves by itself is drawn at most this often (RADAR-04, SCENE-05). */
export const FRAMES_PER_SECOND = 30

const SETTLED = 1e-3

/** A value that swings to its target like a needle on a spring. The time is always passed in. */
export interface Follower {
  readonly target: number
  /** The speed it has is kept, so that a new target never jerks it. */
  aim(target: number, t: number): void
  /** Is at the target at once. */
  jump(target: number): void
  at(t: number): number
  /** It is there, as far as anybody can see: `span` is the length of its scale. */
  isStill(t: number, span: number): boolean
}

/** `pace`: radians a second of the spring; `damping` below 1 lets it swing a little past the target. */
export function createFollower(start: number, pace: number, damping: number): Follower {
  let target = start
  let from = 0
  /** How far it is off, and its speed, at `from`. */
  let off = 0
  let speed = 0
  const ringing = pace * Math.sqrt(Math.max(1e-6, 1 - damping * damping))

  const state = (t: number): { readonly off: number; readonly speed: number } => {
    const dt = Math.max(0, t - from)
    const decay = Math.exp(-damping * pace * dt)
    const second = (speed + damping * pace * off) / ringing
    const [cos, sin] = [Math.cos(ringing * dt), Math.sin(ringing * dt)]
    const now = decay * (off * cos + second * sin)
    return { off: now, speed: decay * ringing * (second * cos - off * sin) - damping * pace * now }
  }

  return {
    get target() {
      return target
    },
    aim(next, t) {
      if (next === target) return
      const now = state(t)
      off = now.off + target - next
      speed = now.speed
      from = t
      target = next
    },
    jump(next) {
      target = next
      off = 0
      speed = 0
    },
    at: (t) => target + state(t).off,
    isStill(t, span) {
      if (off === 0 && speed === 0) return true
      // The largest it can still swing, not where it happens to be: it passes the target on its way.
      const dt = Math.max(0, t - from)
      const second = (speed + damping * pace * off) / ringing
      return Math.exp(-damping * pace * dt) * Math.hypot(off, second) <= Math.abs(span) * SETTLED
    },
  }
}
