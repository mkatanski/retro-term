import { describe, expect, it } from 'vitest'
import type { ProcessInfo } from '@shared/ipc'
import { MAX_ECHOES, busiestFirst, summaryOf, takeCensus } from './census'

const process = (pid: number, name: string, cpu: number, memory = 1e7): ProcessInfo => ({ pid, parent: 1, name, cpu, memory })

describe('RADAR census', () => {
  it('counts, adds up the load in cores and finds the busiest', () => {
    const census = takeCensus([process(1, 'launchd', 0), process(20, 'node', 87.4), process(30, 'vim', 12.6)])
    expect(census.count).toBe(3)
    expect(census.load).toBeCloseTo(1, 6)
    expect(census.busiest?.name).toBe('node')
  })

  it('orders by load, then memory, then pid', () => {
    const ordered = [process(5, 'a', 1, 10), process(4, 'b', 1, 20), process(9, 'c', 3), process(2, 'd', 1, 10)].sort(busiestFirst)
    expect(ordered.map((entry) => entry.pid)).toEqual([9, 4, 2, 5])
  })

  it('RADAR-06 says it in words', () => {
    expect(summaryOf(takeCensus([process(1, 'launchd', 0), process(20, 'node', 87.4)]))).toBe('2 processes, busiest: node 87 %')
    expect(summaryOf(takeCensus([process(20, 'com.apple.WebKit.WebContent', 3)]))).toBe('1 process, busiest: com.apple.WebKit.WebContent 3 %')
    expect(summaryOf(takeCensus([]))).toBe('0 processes')
  })

  it('NFR-09 takes only what makes sense, each pid once, and not without end', () => {
    const odd = [
      process(7, 'ok', 5), process(7, 'twice', 50), process(-1, 'negative', 1), process(1.5, 'half', 1), process(Number.NaN, 'nan', 1),
      process(8, 'wild', Number.NaN, Number.NaN), process(9, 'huge', 1e12, -5),
    ]
    const census = takeCensus(odd)
    expect(census.readings.map((reading) => reading.pid).sort()).toEqual([7, 8, 9])
    expect(census.readings.find((reading) => reading.pid === 8)).toMatchObject({ cpu: 0, memory: 0 })
    expect(census.readings.find((reading) => reading.pid === 9)).toMatchObject({ cpu: 6400, memory: 0 })
    expect(Number.isFinite(census.load)).toBe(true)

    const flood = takeCensus(Array.from({ length: 50_000 }, (_, index) => process(index + 1, 'p', index === 4000 ? 99 : 0)))
    expect(flood.readings.length).toBe(MAX_ECHOES)
    expect(flood.count).toBeLessThanOrEqual(4096)
    expect(flood.readings[0]?.pid).toBe(4001)
  })
})
