import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIRST_LOOK_MS, LOOK_INTERVAL_MS, MOST_FAILURES, PasswordWatch, QUIET_MS } from './password-watch'

const ANSWER_MS = 7

describe('PasswordWatch', () => {
  /** What the terminals are doing. */
  let reading: Set<string>
  let asked: { readonly terminal: string; readonly at: number }[]
  let told: { readonly reads: boolean; readonly at: number }[]
  let running: number
  let most: number
  let answerMs: number
  /** So many questions get no answer. */
  let failures: number
  let watch: PasswordWatch

  const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
  const latest = (): boolean | undefined => told.at(-1)?.reads

  beforeEach(() => {
    vi.useFakeTimers()
    reading = new Set()
    asked = []
    told = []
    running = 0
    most = 0
    answerMs = ANSWER_MS
    failures = 0
    watch = new PasswordWatch({
      ask: async (terminal) => {
        asked.push({ terminal, at: performance.now() })
        running += 1
        most = Math.max(most, running)
        const reads = reading.has(terminal)
        await new Promise((resolve) => setTimeout(resolve, answerMs))
        running -= 1
        failures -= 1
        return failures >= 0 ? null : reads
      },
      onAnswer: (reads) => { told.push({ reads, at: performance.now() }) },
    })
  })
  afterEach(() => { vi.useRealTimers() })

  it('SEC-05 asks nothing while nothing happens', async () => {
    await wait(10_000)
    expect(asked).toEqual([])
    watch.follow('/dev/ttys001')
    await wait(1000)
    const { length } = asked
    expect(length).toBeGreaterThan(0)
    await wait(60_000)
    expect(asked).toHaveLength(length)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SEC-01 looks at once when it is given a terminal', async () => {
    reading.add('/dev/ttys001')
    watch.follow('/dev/ttys001')
    await wait(ANSWER_MS)
    expect(latest()).toBe(true)
  })

  it('SEC-05 looks once more after things have gone quiet, and then never again', async () => {
    watch.follow('/dev/ttys001')
    await wait(5000)
    asked.length = 0
    const at = performance.now()
    watch.touched()
    await wait(10_000)
    expect(asked.map((question) => question.at - at)).toEqual([FIRST_LOOK_MS, FIRST_LOOK_MS + LOOK_INTERVAL_MS])
    expect(FIRST_LOOK_MS + LOOK_INTERVAL_MS).toBeGreaterThanOrEqual(QUIET_MS)
  })

  it('SEC-05 asks at most 5 times in any second, whatever comes', async () => {
    watch.follow('/dev/ttys001')
    for (let step = 0; step < 3000; step += 1) {
      watch.touched()
      await wait(step % 3)
    }
    expect(asked.length).toBeGreaterThan(10)
    for (const { at } of asked) expect(asked.filter((other) => other.at >= at && other.at < at + 1000).length).toBeLessThanOrEqual(5)
  })

  it('SEC-05 never asks twice at the same time', async () => {
    answerMs = 900
    watch.follow('/dev/ttys001')
    for (let step = 0; step < 50; step += 1) {
      watch.touched()
      if (step % 10 === 0) watch.follow(step % 20 === 0 ? '/dev/ttys002' : '/dev/ttys001')
      await wait(100)
    }
    expect(most).toBe(1)
  })

  it.each([0, 1, 30, 60, 90, 120, 150, 199])('SEC-01 sees within 300 ms that a password is read %i ms after the last output', async (delay) => {
    watch.follow('/dev/ttys001')
    await wait(5000)
    // Whatever the beat of the questions is just now.
    for (let offset = 0; offset < LOOK_INTERVAL_MS; offset += 20) {
      reading.clear()
      watch.touched()
      await wait(offset)
      watch.touched()
      await wait(delay)
      reading.add('/dev/ttys001')
      const from = performance.now()
      await wait(300)
      expect(latest()).toBe(true)
      expect((told.find(({ reads, at }) => reads && at >= from)?.at ?? Infinity) - from).toBeLessThan(300)
      reading.clear()
      watch.touched()
      await wait(300)
      expect(latest()).toBe(false)
      await wait(1000)
    }
  })

  it('SEC-01 asks again when it gets no answer, and says nothing meanwhile', async () => {
    watch.follow('/dev/ttys001')
    await wait(5000)
    told.length = 0
    reading.add('/dev/ttys001')
    failures = MOST_FAILURES - 1
    watch.touched()
    await wait(FIRST_LOOK_MS + ANSWER_MS + (MOST_FAILURES - 1) * LOOK_INTERVAL_MS)
    expect(told.map(({ reads }) => reads)).toEqual([true])
  })

  it('SEC-05 takes it for no password when no answer ever comes, and asks no more', async () => {
    reading.add('/dev/ttys001')
    watch.follow('/dev/ttys001')
    await wait(5000)
    asked.length = 0
    failures = Number.POSITIVE_INFINITY
    watch.touched()
    await wait(5000)
    expect(latest()).toBe(false)
    expect(asked).toHaveLength(MOST_FAILURES)
    await wait(60_000)
    expect(asked).toHaveLength(MOST_FAILURES)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SEC-01 keeps back what is still to be said about a terminal that is no longer followed', async () => {
    answerMs = 100
    reading.add('/dev/ttys001')
    watch.follow('/dev/ttys001')
    await wait(50)
    watch.follow('/dev/ttys002')
    await wait(60)
    expect(told).toEqual([])
    await wait(1000)
    expect(asked.map(({ terminal }) => terminal)).toEqual(['/dev/ttys001', '/dev/ttys002', '/dev/ttys002'])
    expect(told.map(({ reads }) => reads)).toEqual([false, false])
  })

  it('SEC-05 following the same terminal again changes nothing', async () => {
    watch.follow('/dev/ttys001')
    await wait(5000)
    const { length } = asked
    watch.follow('/dev/ttys001')
    await wait(5000)
    expect(asked).toHaveLength(length)
  })

  it('SEC-05 asks nothing about nobody, and hears nothing', async () => {
    watch.follow('/dev/ttys001')
    watch.follow(null)
    const { length } = asked
    watch.touched()
    await wait(5000)
    expect(asked).toHaveLength(length)
    expect(told).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})
