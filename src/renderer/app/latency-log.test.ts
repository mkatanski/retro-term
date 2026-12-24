import { describe, expect, it } from 'vitest'
import { createLatencyLog } from './latency-log'

describe('createLatencyLog', () => {
  it('NFR-01 records the time from the last begin to its end', () => {
    const log = createLatencyLog()
    log.begin(100)
    log.begin(200)
    log.end(203)
    expect(log.values).toEqual([3])
  })

  it('records nothing without a begin, or twice for one', () => {
    const log = createLatencyLog()
    log.end(5)
    log.begin(10)
    log.end(11)
    log.end(12)
    expect(log.values).toEqual([1])
  })

  it('can be asked whether it is measuring, and told to forget it', () => {
    const log = createLatencyLog()
    log.begin(1)
    expect(log.isOpen).toBe(true)
    log.cancel()
    expect(log.isOpen).toBe(false)
    log.end(2)
    expect(log.values).toEqual([])
  })

  it('keeps the latest 200', () => {
    const log = createLatencyLog()
    for (let index = 0; index < 250; index += 1) {
      log.begin(0)
      log.end(index)
    }
    expect(log.values).toHaveLength(200)
    expect(log.values.at(-1)).toBe(249)
  })
})
