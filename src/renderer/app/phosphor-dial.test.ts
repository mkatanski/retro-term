import type { PhosphorId } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createPhosphorDial } from './phosphor-dial'

function setup(start: PhosphorId = 'amber') {
  const state = { t: 0, phosphor: start, isRepeating: false, chosen: [] as PhosphorId[] }
  const turn = createPhosphorDial({
    now: () => state.t,
    current: () => state.phosphor,
    choose: (id) => {
      state.phosphor = id
      state.chosen.push(id)
    },
    isRepeating: () => state.isRepeating,
  })
  return { state, turn }
}

describe('createPhosphorDial', () => {
  it('CTRL-08 goes from one preset to the next, around both ends', () => {
    const { state, turn } = setup()
    for (const direction of [1, 1, -1, -1, -1] as const) turn(direction)
    expect(state.chosen).toEqual(['p7', 'color', 'p7', 'amber', 'green'])
  })

  it('NFR-08 a wheel, a drag or a held key changes the colour at most 3 times a second', () => {
    for (const kind of ['turn', 'press'] as const) {
      const { state, turn } = setup()
      turn(1, 'press')
      state.isRepeating = kind === 'press'
      for (let index = 0; index < 60; index += 1) {
        state.t += 1 / 30
        turn(1, kind)
      }
      expect(state.chosen.length).toBeGreaterThanOrEqual(6)
      expect(state.chosen.length).toBeLessThanOrEqual(7)
    }
  })
})
