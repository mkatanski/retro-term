import { describe, expect, it } from 'vitest'
import { NO_LOAD, noteLoad, type LoadHistory } from './load-history'

const noted = (...samples: (readonly [t: number, load: number])[]): LoadHistory =>
  samples.reduce((history, [t, load]) => noteLoad(history, t, () => load), NO_LOAD)

describe('LOAD-01 the last minute of the load', () => {
  it('takes one sample a second and asks for no more', () => {
    const history = noted([10.2, 0.1])
    expect(noteLoad(history, 10.9, () => { throw new Error('asked too often') })).toBe(history)
    expect(noteLoad(history, 11, () => 0.2).samples).toEqual([0.1, 0.2])
  })

  it('counts missed seconds with the last load seen, and keeps a minute', () => {
    expect(noted([10, 0.1], [14, 0.5]).samples).toEqual([0.1, 0.1, 0.1, 0.1, 0.5])
    const later = noted([10, 0.1], [5000, 0.5]).samples
    expect([later.length, later[0], later.at(-1)]).toEqual([60, 0.1, 0.5])
  })

  it('stands still when the clock does not go on', () => {
    expect(noted([10, 0.1], [9, 0.7]).samples).toEqual([0.1])
  })
})
