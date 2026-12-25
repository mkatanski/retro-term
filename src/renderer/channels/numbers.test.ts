import { describe, expect, it } from 'vitest'
import { isChannelNumber, lowestFree, nearest, next } from './numbers'

describe('channel numbers', () => {
  it.each([[[], 1], [[1], 2], [[1, 2, 4], 3], [[2, 3], 1], [[1, 2, 3, 4, 5, 6, 7], 8], [[1, 2, 3, 4, 5, 6, 7, 8], null]] as const)(
    'CHAN-02 the lowest free one beside %j is %s', (open, expected) => {
      expect(lowestFree(open)).toBe(expected)
    })

  it.each([[[1, 2, 5], 3, 2], [[1, 5], 4, 5], [[1, 3], 2, 1], [[8], 1, 8], [[2, 3], 1, 2]] as const)(
    'CHAN-05 the nearest in %j to %i is %i, the lower of two', (open, closed, expected) => {
      expect(nearest(open, closed)).toBe(expected)
    })

  it.each([[[1, 2, 5], 1, 1, 2], [[1, 2, 5], 2, 1, 5], [[1, 2, 5], 5, 1, 1], [[1, 2, 5], 1, -1, 5], [[1, 2, 5], 5, -1, 2], [[4], 4, 1, 4]] as const)(
    'CHAN-03 in %j, from %i by %i comes %i', (open, from, direction, expected) => {
      expect(next(open, from, direction)).toBe(expected)
    })

  it.each([[1, true], [8, true], [0, false], [9, false], [1.5, false], [Number.NaN, false]])('%d exists: %s', (number, expected) => {
    expect(isChannelNumber(number)).toBe(expected)
  })
})
