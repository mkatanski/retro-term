const KEPT = 200

/** Durations between two moments of the same clock, most recent last. */
export interface LatencyLog {
  /** Starts anew if it was already measuring. */
  begin(at: number): void
  end(at: number): void
  cancel(): void
  readonly isOpen: boolean
  readonly values: readonly number[]
}

export function createLatencyLog(): LatencyLog {
  const values: number[] = []
  let startedAt: number | null = null

  return {
    begin(at) {
      startedAt = at
    },
    end(at) {
      if (startedAt === null) return
      values.push(at - startedAt)
      if (values.length > KEPT) values.shift()
      startedAt = null
    },
    cancel() {
      startedAt = null
    },
    get isOpen() {
      return startedAt !== null
    },
    values,
  }
}
