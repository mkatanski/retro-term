import { describe, expect, it } from 'vitest'
import { formatIdle, formatLoad, legendSlots } from './legend'

describe('RADAR legend', () => {
  it.each([
    [0, '00:00'], [59.9, '00:59'], [61, '01:01'], [3599, '59:59'], [3600, '1:00:00'], [36_000 + 62, '10:01:02'],
    [1e9, '99:59:59'], [-4, '00:00'], [Number.NaN, '00:00'],
  ])('writes %s s of idling as %s', (seconds, text) => {
    expect(formatIdle(seconds)).toBe(text)
  })

  it.each([[0, '0.00'], [3.418, '3.42'], [12.5, '12.5'], [250, '250'], [Number.NaN, '0.00'], [1e9, '999']])('writes a load of %s as %s', (load, text) => {
    expect(formatLoad(load)).toBe(text)
  })

  it('stands in the four corners', () => {
    const slots = legendSlots({ count: 214, load: 3.418, idleSeconds: 432 }, 74, 15)
    expect(slots.map((slot) => [slot.col, slot.row, slot.text])).toEqual([
      [0, 0, '214 PROCESSES'],
      [74 - 9, 0, 'LOAD 3.42'],
      [0, 14, 'IDLE 07:12'],
      [74 - 11, 14, 'RINGS % CPU'],
    ])
  })

  it('counts one process as one', () => {
    expect(legendSlots({ count: 1, load: 0, idleSeconds: 0 }, 74, 15)[0]?.text).toBe('1 PROCESS')
  })

  it('drops what a narrow or low screen has no room for', () => {
    expect(legendSlots({ count: 214, load: 3.4, idleSeconds: 432 }, 20, 15).map((slot) => slot.text)).toEqual(['214 PROCESSES', 'IDLE 07:12'])
    expect(legendSlots({ count: 214, load: 3.4, idleSeconds: 432 }, 74, 1).map((slot) => slot.text)).toEqual(['214 PROCESSES', 'LOAD 3.40'])
    expect(legendSlots({ count: 214, load: 3.4, idleSeconds: 432 }, 5, 5)).toEqual([])
  })
})
