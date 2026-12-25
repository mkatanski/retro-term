import type { ProcessInfo } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PROCESS_INTERVAL_MS, ProcessWatch } from './process-watch'

const some = (pid: number): ProcessInfo[] => [{ pid, parent: 1, name: 'zsh', cpu: 0, memory: 1 }]

interface Run {
  readonly signal: AbortSignal
  finish(processes: readonly ProcessInfo[]): Promise<void>
  fail(error: Error): Promise<void>
}

describe('ProcessWatch', () => {
  let runs: Run[]
  let lists: (readonly ProcessInfo[])[]
  let watch: ProcessWatch

  beforeEach(() => {
    vi.useFakeTimers()
    runs = []
    lists = []
    watch = new ProcessWatch({
      list: (signal) =>
        new Promise((resolve, reject) => {
          const settle = async (act: () => void): Promise<void> => {
            act()
            await vi.advanceTimersByTimeAsync(0)
          }
          runs.push({ signal, finish: (processes) => settle(() => { resolve(processes) }), fail: (error) => settle(() => { reject(error) }) })
        }),
      onList: (processes) => lists.push(processes),
    })
    watch.setVisible(true)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const last = (): Run => {
    const run = runs.at(-1)
    if (run === undefined) throw new Error('nothing has run')
    return run
  }

  it('RADAR-04 lists nothing until somebody watches, then at once and every 2 s', async () => {
    await vi.advanceTimersByTimeAsync(10_000)
    expect(runs).toHaveLength(0)
    watch.setWatched(true)
    await vi.advanceTimersByTimeAsync(0)
    await last().finish(some(1))
    expect(lists).toEqual([some(1)])
    await vi.advanceTimersByTimeAsync(PROCESS_INTERVAL_MS - 1)
    expect(runs).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(runs).toHaveLength(2)
  })

  it('RADAR-04 never starts a second run beside a slow one', async () => {
    watch.setWatched(true)
    await vi.advanceTimersByTimeAsync(5 * PROCESS_INTERVAL_MS)
    expect(runs).toHaveLength(1)
    await last().finish(some(1))
    expect(runs).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(PROCESS_INTERVAL_MS)
    expect(runs).toHaveLength(2)
  })

  it.each([
    ['nobody watches any more', () => { watch.setWatched(false) }, () => { watch.setWatched(true) }],
    ['the window is hidden', () => { watch.setVisible(false) }, () => { watch.setVisible(true) }],
  ])('RADAR-04 stops when %s, ends the run and keeps its result back', async (_when, stop, start) => {
    watch.setWatched(true)
    await vi.advanceTimersByTimeAsync(0)
    stop()
    expect(last().signal.aborted).toBe(true)
    await last().finish(some(1))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(lists).toEqual([])
    expect(runs).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
    start()
    await vi.advanceTimersByTimeAsync(PROCESS_INTERVAL_MS)
    expect(runs).toHaveLength(2)
    await last().finish(some(2))
    expect(lists).toEqual([some(2)])
  })

  it('RADAR-04 cannot be driven faster by switching it on and off', async () => {
    for (let i = 0; i < 50; i++) {
      watch.setWatched(true)
      await vi.advanceTimersByTimeAsync(10)
      watch.setWatched(false)
      for (const run of runs) await run.finish([])
    }
    expect(runs.length).toBeLessThanOrEqual(1)
  })

  it('goes on after a failure and complains about it once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    watch.setWatched(true)
    await vi.advanceTimersByTimeAsync(0)
    await last().fail(new Error('no ps'))
    await vi.advanceTimersByTimeAsync(PROCESS_INTERVAL_MS)
    await last().fail(new Error('no ps'))
    await vi.advanceTimersByTimeAsync(PROCESS_INTERVAL_MS)
    await last().finish(some(3))
    expect(lists).toEqual([some(3)])
    expect(warn).toHaveBeenCalledOnce()
  })
})
