import { createLatencyLog } from './latency-log'

/** Measures how long output of the PTY takes to reach the screen (NFR-01). Milliseconds. */
export interface EchoMeter {
  arrived(at: number): void
  /** All that had arrived is now in the terminal. */
  parsed(): void
  /** A frame was due; `drawn` tells whether there was anything to draw. */
  frame(at: number, drawn: boolean): void
  readonly values: readonly number[]
}

export function createEchoMeter(): EchoMeter {
  const log = createLatencyLog()
  let isParsed = false

  return {
    arrived(at) {
      if (!log.isOpen) log.begin(at)
    },
    parsed() {
      isParsed = true
    },
    frame(at, drawn) {
      if (!isParsed) return
      isParsed = false
      if (drawn) log.end(at)
      else log.cancel()
    },
    values: log.values,
  }
}
