import { wheelNotches, type LegacyWheelDelta } from './wheel-notches'

type Wheel = Pick<WheelEvent, 'deltaY' | 'deltaMode'> & LegacyWheelDelta

/** Turns wheel deltas, which may be fractions of a line, into whole lines (INPUT-08). */
export class WheelSteps {
  /** In px, because adding up fractions of a line would lose some. */
  private remainder = 0

  /** Lines to scroll now; negative is up. */
  add({ deltaY, deltaMode, wheelDeltaY = 0 }: Wheel, cellHeight: number, rows: number): number {
    const notches = wheelNotches(deltaY, wheelDeltaY)
    const wanted = deltaMode === 0 ? deltaY : deltaY * cellHeight * (deltaMode === 1 ? 1 : rows)
    // A slow notch of a mouse wheel is only a few px, and a click of the wheel that does nothing feels broken.
    const least = notches === null ? 0 : Math.abs(notches) * cellHeight
    const pixels = Math.sign(wanted) * Math.max(Math.abs(wanted), least)
    if (pixels * this.remainder < 0) this.remainder = 0
    const total = this.remainder + pixels
    const steps = Math.trunc(total / cellHeight)
    this.remainder = total - steps * cellHeight
    return steps
  }
}
