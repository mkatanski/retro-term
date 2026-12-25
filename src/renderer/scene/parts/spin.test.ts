import { describe, expect, it } from 'vitest'
import { DEGREE } from '../curve'
import { createSpin } from './spin'

describe('SCENE-05 something that turns', () => {
  it('turns by so many degrees a second from when it came on', () => {
    const spin = createSpin(90, 10)
    expect(spin.at(10, false)).toBe(0)
    expect(spin.at(11, false)).toBeCloseTo(90 * DEGREE, 9)
    expect(spin.at(15, false)).toBeCloseTo(90 * DEGREE, 9)
    expect(createSpin(-90, 0).at(1, false)).toBeCloseTo(-90 * DEGREE, 9)
  })

  it('goes on from where it is at another speed, and stops there', () => {
    const spin = createSpin(90, 0)
    spin.aim(10, 1)
    expect(spin.at(2, false)).toBeCloseTo(100 * DEGREE, 9)
    spin.aim(0, 2)
    expect(spin.at(9, false)).toBeCloseTo(100 * DEGREE, 9)
    expect(spin.isTurning(false)).toBe(false)
  })

  it('SCENE-06 stands upright where nothing may move', () => {
    const spin = createSpin(90, 0)
    expect(spin.at(1, true)).toBe(0)
    expect(spin.isTurning(true)).toBe(false)
  })
})
