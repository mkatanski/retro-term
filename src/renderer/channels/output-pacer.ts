type Write = (data: string, parsed: () => void) => void

/** The way of the output of one channel to its terminal. */
export interface PacedOutput {
  readonly write: Write
  /** Whether this is the channel on the screen. */
  setShown(shown: boolean): void
  /** Drops what is still waiting. */
  dispose(): void
}

export interface OutputPacer {
  channel(write: Write): PacedOutput
}

interface Lane {
  readonly write: Write
  readonly waiting: { readonly data: string; readonly parsed: () => void }[]
}

/**
 * Keeps a flood of output in the background from holding up the channel on the screen (CHAN-06). Terminals parse on
 * the thread that also takes keys and draws, and one with a backlog holds it for 12 ms at a time. So the output of
 * the shown channel is written at once, while all others together get one chunk per turn of the event loop: a
 * millisecond or two. Nothing is lost by it, because main stops reading a shell that is too far ahead.
 */
export function createOutputPacer(nextTurn: (run: () => void) => void): OutputPacer {
  /** Channels with output waiting; the first one is next. */
  let queue: readonly Lane[] = []
  /** The lane whose chunk is being parsed. */
  let parsing: Lane | null = null
  let hasTurn = false

  const schedule = (): void => {
    if (hasTurn || parsing !== null || queue.length === 0) return
    hasTurn = true
    nextTurn(() => {
      hasTurn = false
      writeNext()
    })
  }

  const writeNext = (): void => {
    const [lane, ...others] = queue
    const chunk = lane?.waiting.shift()
    if (lane === undefined || chunk === undefined) return
    queue = lane.waiting.length > 0 ? [...others, lane] : others
    parsing = lane
    lane.write(chunk.data, () => {
      // A closed or shown channel is no longer waited for.
      if (parsing === lane) parsing = null
      chunk.parsed()
      schedule()
    })
  }

  const leave = (lane: Lane): void => {
    queue = queue.filter((other) => other !== lane)
    if (parsing === lane) parsing = null
    schedule()
  }

  return {
    channel(write) {
      let isShown = false
      let isDisposed = false
      const lane: Lane = {
        write: (data, parsed) => {
          write(data, () => {
            if (!isDisposed) parsed()
          })
        },
        waiting: [],
      }

      return {
        write(data, parsed) {
          if (isDisposed) return
          if (isShown) {
            lane.write(data, parsed)
            return
          }
          lane.waiting.push({ data, parsed })
          if (lane.waiting.length === 1) queue = [...queue, lane]
          schedule()
        },
        setShown(shown) {
          isShown = shown
          if (!shown) return
          for (const { data, parsed } of lane.waiting.splice(0)) lane.write(data, parsed)
          leave(lane)
        },
        dispose() {
          isDisposed = true
          lane.waiting.length = 0
          leave(lane)
        },
      }
    },
  }
}
