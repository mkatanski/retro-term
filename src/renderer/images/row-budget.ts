/** Twice what a history of the usual length keeps: pictures that take up more rows within a second have gone before anybody saw them. */
export const MOST_ROWS = 20_000

export interface RowBudget {
  /** Whether a picture may have that many rows now. They are spent then. */
  spend(rows: number, t: number): boolean
}

/** MOST_ROWS at once, and as many a second in the long run. */
export function createRowBudget(): RowBudget {
  let left = MOST_ROWS
  let countedAt = 0
  return {
    spend(rows, t) {
      left = Math.min(MOST_ROWS, left + Math.max(0, t - countedAt) * MOST_ROWS)
      countedAt = t
      if (rows > left) return false
      left -= rows
      return true
    },
  }
}
