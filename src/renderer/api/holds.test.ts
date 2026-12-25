import { describe, expect, it } from 'vitest'
import { createHolds } from './holds'

interface Things {
  readonly glow: number
  readonly colour: string
}

const make = () => createHolds<Things>(['glow', 'colour'])

describe('what several clients hold (API-04)', () => {
  it('the value that was set last counts, for each name by itself', () => {
    const holds = make()
    holds.set(1, { glow: 0.1, colour: 'green' })
    holds.set(2, { glow: 0.2 })
    holds.set(1, { colour: 'ice' })
    expect(holds.get('glow')).toEqual({ client: 2, value: 0.2 })
    expect(holds.get('colour')).toEqual({ client: 1, value: 'ice' })
  })

  it('when a client goes the one before it counts, and then nobody', () => {
    const holds = make()
    holds.set(1, { glow: 0.1 })
    holds.set(2, { glow: 0.2 })
    holds.release(2)
    expect(holds.get('glow')).toEqual({ client: 1, value: 0.1 })
    holds.release(1)
    expect(holds.get('glow')).toBeUndefined()
  })

  it('null gives back what this client holds, and nothing of the others', () => {
    const holds = make()
    holds.set(1, { glow: 0.1, colour: 'green' })
    holds.set(2, { glow: 0.2 })
    holds.set(2, { glow: null, colour: null })
    expect(holds.get('glow')).toEqual({ client: 1, value: 0.1 })
    expect(holds.get('colour')).toEqual({ client: 1, value: 'green' })
  })

  it('NFR-09 a client has one value of a name, however often it sets it', () => {
    const holds = make()
    for (let glow = 0; glow < 1000; glow += 1) holds.set(1, { glow })
    holds.set(1, { glow: null })
    expect(holds.get('glow')).toBeUndefined()
  })

  it('API-05 dropped, a name belongs to nobody, whoever held it', () => {
    const holds = make()
    holds.set(1, { glow: 0.1, colour: 'green' })
    holds.set(2, { glow: 0.2 })
    holds.drop('glow')
    expect(holds.get('glow')).toBeUndefined()
    expect(holds.get('colour')?.value).toBe('green')
  })

  it('knows only its own names', () => {
    const holds = make()
    holds.set(1, { glow: 1, ...{ other: 2 } })
    expect(holds.names).toEqual(['glow'])
  })
})
