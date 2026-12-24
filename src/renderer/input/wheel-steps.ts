/** Turns wheel deltas, which may be fractions of a line, into whole lines (INPUT-08). */
export class WheelSteps {
  /** In px, because adding up fractions of a line would lose some. */
  private remainder = 0

  /** Lines to scroll now; negative is up. */
  add({ deltaY, deltaMode }: Pick<WheelEvent, 'deltaY' | 'deltaMode'>, cellHeight: number, rows: number): number {
    const pixels = deltaMode === 0 ? deltaY : deltaY * cellHeight * (deltaMode === 1 ? 1 : rows)
    if (pixels * this.remainder < 0) this.remainder = 0
    const total = this.remainder + pixels
    const steps = Math.trunc(total / cellHeight)
    this.remainder = total - steps * cellHeight
    return steps
  }
}
