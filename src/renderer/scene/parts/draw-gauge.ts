import type { Brush } from '../brush'
import { DEGREE, drawArc } from '../curve'

/** Degrees to either side of straight up: the scale is open at the bottom, where the label stands. */
const SWING = 135
const RIM_LIGHT = 0.5
const TICK_LIGHT = 0.6
const HUB = 5
/** Short ticks between two long ones, as many as have room: this far apart at least, reference px. */
const SHORT_TICKS = [10, 5, 2] as const
const TICK_ROOM = 4
/** In parts of the radius. */
const NEEDLE = { tail: -0.14, tip: 0.8 } as const
const LONG_TICK = 0.85
const SHORT_TICK = 0.93
/** A needle that swings past the end of the scale meets a pin. */
const PIN = 0.02

export interface Dial {
  readonly cx: number
  readonly cy: number
  readonly radius: number
  /** Spaces between the long ticks. */
  readonly ticks: number
  readonly light: number
  /** Of the needle, reference px. */
  readonly width: number
  readonly unit: number
}

/** `part`: where the needle points, 0..1 of the scale. */
export function drawGauge(brush: Brush, { cx, cy, radius, ticks, light, width, unit }: Dial, part: number): void {
  if (radius <= 0) return
  const thin = Math.max(1, unit * 1.1)
  const dim = Math.min(1, light)
  const spoke = (angle: number, from: number, to: number, pen: number, glow: number): void => {
    const [x, y] = [radius * Math.sin(angle), -radius * Math.cos(angle)]
    brush.stroke(cx + x * from, cy + y * from, cx + x * to, cy + y * to, pen, glow)
  }
  const angleAt = (share: number): number => (share * 2 - 1) * SWING * DEGREE

  drawArc(brush, cx, cy, radius, -SWING * DEGREE, SWING * DEGREE, { width: thin * 1.3, light: RIM_LIGHT * dim })
  const space = (radius * 2 * SWING * DEGREE) / ticks
  const between = SHORT_TICKS.find((count) => space / count >= TICK_ROOM * unit) ?? 1
  for (let tick = 0; tick <= ticks * between; tick += 1) {
    const isLong = tick % between === 0
    spoke(angleAt(tick / (ticks * between)), isLong ? LONG_TICK : SHORT_TICK, 1, thin * (isLong ? 1.3 : 1), TICK_LIGHT * dim)
  }
  const angle = angleAt(Math.min(1 + PIN, Math.max(-PIN, part)))
  spoke(angle, NEEDLE.tail, NEEDLE.tip, width * unit * 1.4, light)
  brush.stroke(cx, cy, cx, cy, Math.min(HUB * unit, radius * 0.3), light)
}
