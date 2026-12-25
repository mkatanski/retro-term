import { describe, expect, it } from 'vitest'
import { createHeldKeys } from './held-keys'

const FRESH = { repeat: false }
const HELD = { repeat: true }

describe('createHeldKeys', () => {
  it('lets a held key repeat', () => {
    const keys = createHeldKeys()
    expect([FRESH, HELD, HELD].map((event) => keys.pressed(event))).toEqual([true, true, true])
  })

  it('CHAN-05 a key that has closed a channel means nothing to the next one until it is pressed anew', () => {
    const keys = createHeldKeys()
    keys.pressed(FRESH)
    keys.drop()
    expect([HELD, HELD].map((event) => keys.pressed(event))).toEqual([false, false])
    // Letting Ctrl go does not make the D that is still held a new key.
    keys.released()
    expect(keys.pressed(HELD)).toBe(false)
    expect(keys.pressed(FRESH)).toBe(true)
    expect(keys.pressed(HELD)).toBe(true)
  })

  it('NFR-08 tells whether a command comes from a key that repeats', () => {
    const keys = createHeldKeys()
    expect(keys.isRepeating).toBe(false)
    keys.pressed(FRESH)
    expect(keys.isRepeating).toBe(false)
    keys.pressed(HELD)
    expect(keys.isRepeating).toBe(true)
    keys.released()
    expect(keys.isRepeating).toBe(false)
  })
})
