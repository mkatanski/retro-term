export interface QueueOptions {
  readonly atOnce: number
  readonly mostWaiting: number
}

/** Runs only some jobs at a time; the others wait for their turn. Returns null for one too many. */
export type Queue = <T>(job: () => Promise<T>) => Promise<T> | null

export function createQueue({ atOnce, mostWaiting }: QueueOptions): Queue {
  const waiting: (() => void)[] = []
  let running = 0

  const run = async <T>(job: () => Promise<T>): Promise<T> => {
    // Whoever has finished hands its place on, so `running` stays as it is.
    if (running < atOnce) running += 1
    else await new Promise<void>((resolve) => { waiting.push(resolve) })
    try {
      return await job()
    } finally {
      const next = waiting.shift()
      if (next === undefined) running -= 1
      else next()
    }
  }

  return (job) => (running >= atOnce && waiting.length >= mostWaiting ? null : run(job))
}
