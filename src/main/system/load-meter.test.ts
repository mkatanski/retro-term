import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOAD_INTERVAL_MS, LoadMeter, type CoreTimes } from './load-meter'

const core = (busy: number, idle: number): CoreTimes => ({ times: { user: busy / 2, nice: 0, sys: busy / 4, irq: busy / 4, idle } })

describe('LoadMeter', () => {
  let cores: CoreTimes[]
  let reported: number[]
  let meter: LoadMeter

  beforeEach(() => {
    vi.useFakeTimers()
    cores = [core(1000, 9000), core(500, 9500)]
    reported = []
    meter = new LoadMeter({ cores: () => cores, onChange: (load) => reported.push(load) })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  /** Lets one interval pass in which each core worked for its share of the time. */
  function pass(...shares: number[]): void {
    cores = cores.map((before, index) => {
      const share = shares[index] ?? 0
      const { user, sys, irq, idle } = before.times
      return { times: { user: user + 2000 * share, nice: 0, sys, irq, idle: idle + 2000 * (1 - share) } }
    })
    vi.advanceTimersByTime(LOAD_INTERVAL_MS)
  }

  it('LOAD-01 reports the load of all cores since the last look, not since the machine was started', () => {
    meter.setActive(true)
    expect(reported).toEqual([])
    pass(1, 0.5)
    expect(reported).toEqual([0.75])
    pass(0, 0)
    expect(reported).toEqual([0.75, 0])
  })

  it('LOAD-01 speaks in steps of 5 % and stays quiet within one', () => {
    meter.setActive(true)
    pass(0.31, 0.31)
    pass(0.29, 0.29)
    pass(0.32, 0.31)
    expect(reported).toEqual([0.3])
    pass(0.34, 0.34)
    expect(reported).toEqual([0.3, 0.35])
    expect(meter.load).toBe(0.35)
  })

  it('LOAD-01 does not look while the window is hidden, and leaves that time out afterwards', () => {
    meter.setActive(true)
    pass(0.5, 0.5)
    meter.setActive(false)
    expect(vi.getTimerCount()).toBe(0)
    pass(1, 1)
    expect(reported).toEqual([0.5])
    meter.setActive(true)
    pass(0.1, 0.1)
    expect(reported).toEqual([0.5, 0.1])
  })

  it('looks once per interval however often it is switched on', () => {
    meter.setActive(true)
    meter.setActive(true)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('skips a look that makes no sense', () => {
    meter.setActive(true)
    vi.advanceTimersByTime(LOAD_INTERVAL_MS)
    cores = [core(1, 1)]
    vi.advanceTimersByTime(LOAD_INTERVAL_MS)
    cores = []
    vi.advanceTimersByTime(LOAD_INTERVAL_MS)
    expect(reported).toEqual([])
    expect(meter.load).toBeNull()
  })
})
