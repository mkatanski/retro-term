import { FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { zoomStep } from './zoom'

const walk = (from: number, direction: 1 | -1, dpr: number): number[] => {
  const sizes = [from]
  for (let next = zoomStep(from, direction, dpr); next !== sizes.at(-1); next = zoomStep(next, direction, dpr)) sizes.push(next)
  return sizes
}

describe('zoomStep (TEXT-05)', () => {
  it('goes through every size at 2x and stops at both ends', () => {
    expect(walk(12.5, 1, 2)).toEqual([...FONT_SIZES])
    expect(walk(50, -1, 2)).toEqual([...FONT_SIZES].reverse())
  })

  it('at 1x skips the sizes that would look the same', () => {
    expect(walk(25, 1, 1)).toEqual([25, 31.25, 43.75])
    expect(walk(25, -1, 1)).toEqual([25, 12.5])
  })
})
