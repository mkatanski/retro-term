import type { CellGrid } from '../../contracts/cell-grid'

/** Age reported for cells that must not flash, in seconds. */
const SETTLED = 1000
const MASS_CHANGE = 0.25

/** Decides which cells count as freshly written, so that scrolling does not strobe. */
export class FreshnessTracker {
  /** Time of the newest change seen so far. */
  #seen = Number.NEGATIVE_INFINITY
  /** Changes up to here belong to a mass change. */
  #calmUntil = Number.NEGATIVE_INFINITY

  /** Call once per frame in which the grid changed. */
  observe({ changedAt }: CellGrid): void {
    const before = this.#seen
    let changed = 0
    for (const time of changedAt) {
      if (time <= before) continue
      changed++
      if (time > this.#seen) this.#seen = time
    }
    if (changed > changedAt.length * MASS_CHANGE) this.#calmUntil = this.#seen
  }

  /** Seconds since the cell was written. */
  age(changedAt: number, time: number): number {
    return changedAt <= this.#calmUntil ? SETTLED : Math.min(SETTLED, Math.max(0, time - changedAt))
  }
}
