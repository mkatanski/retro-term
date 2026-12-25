import { describe, expect, it } from 'vitest'
import { createKeyClaims } from './key-claims'

function setup() {
  const log: string[] = []
  const keys = createKeyClaims((client, key, action) => { log.push(`${client}: ${key} ${action}`) })
  return { keys, log }
}

describe('createKeyClaims', () => {
  it('API-04 a claimed key has the legend and the lamp of the program, which hears of every press', () => {
    const { keys, log } = setup()
    keys.set(1, { 2: { legend: 'FIRE', light: 0.5 } })
    const claim = keys.claims.get(2)
    expect(claim).toMatchObject({ legend: 'FIRE', light: 0.5 })
    expect([...keys.claims.keys()]).toEqual([2])
    claim?.press()
    claim?.release()
    expect(log).toEqual(['1: 2 press', '1: 2 release'])
  })

  it('the client that came last has the key, and when it goes the one before', () => {
    const { keys, log } = setup()
    keys.set(1, { 1: { legend: 'ONE', light: 0 } })
    keys.set(2, { 1: { legend: 'TWO', light: 0 } })
    expect(keys.claims.get(1)?.legend).toBe('TWO')
    keys.release(2)
    keys.claims.get(1)?.press()
    expect(log).toEqual(['1: 1 press'])
    keys.release(1)
    expect(keys.claims.size).toBe(0)
  })

  it('a key that gets another face while it is down is let go where it was pressed', () => {
    const { keys, log } = setup()
    keys.set(1, { 1: { legend: 'A', light: 0 } })
    keys.claims.get(1)?.press()
    keys.set(1, { 1: { legend: 'B', light: 1 } })
    expect(log).toEqual(['1: 1 press'])
    keys.claims.get(1)?.release()
    expect(log).toEqual(['1: 1 press', '1: 1 release'])
  })

  it('no program is left with a key down: not when another takes it, nor when it is given back or cannot be reached any more', () => {
    const { keys, log } = setup()
    const claim = { legend: '', light: 0 }
    keys.set(1, { 1: claim, 2: claim, 3: claim })
    for (const key of [1, 2, 3]) keys.claims.get(key)?.press()
    log.length = 0
    keys.set(2, { 1: claim })
    keys.set(1, { 2: null })
    keys.letGo()
    keys.letGo()
    expect(log).toEqual(['1: 1 release', '1: 2 release', '1: 3 release'])
  })

  it('says nothing twice, and nothing to a client that has gone', () => {
    const { keys, log } = setup()
    keys.set(1, { 1: { legend: '', light: 0 } })
    const claim = keys.claims.get(1)
    claim?.release()
    claim?.press()
    claim?.press()
    keys.release(1)
    claim?.release()
    claim?.press()
    expect(log).toEqual(['1: 1 press'])
  })

  it('is the same map until something changes, and never holds more than a key can show', () => {
    const { keys } = setup()
    keys.set(1, { 1: { legend: 'MUCHTOOLONG', light: 9 }, 6: { legend: 'NO', light: 0 } })
    expect(keys.claims).toBe(keys.claims)
    expect([...keys.claims.values()]).toMatchObject([{ legend: 'MUCHTO', light: 1 }])
    const before = keys.claims
    keys.set(1, { 1: { legend: 'MUCHTOOLONG', light: 9 } })
    expect(keys.claims).toBe(before)
  })
})
