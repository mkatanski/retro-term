import { describe, expect, it } from 'vitest'
import { StrokeList } from './stroke-list'
import { createStrokeMix } from './stroke-mix'

const PEN = { width: 2, light: 1 }

describe('createStrokeMix TERM-13', () => {
  it('leaves a drawing alone that has the tube to itself', () => {
    const mix = createStrokeMix()
    const drawing = new StrokeList().dot(1, 1, PEN)
    expect(mix(drawing, null)).toBe(drawing)
    expect(mix(null, drawing)).toBe(drawing)
    expect(mix(null, null)).toBeNull()
  })

  it('makes one drawing out of two, anew only when one of them has changed', () => {
    const mix = createStrokeMix()
    const [one, other] = [new StrokeList().dot(1, 1, PEN), new StrokeList().dot(2, 2, PEN).dot(3, 3, PEN)]
    const mixed = mix(one, other)
    expect(mixed?.count).toBe(3)
    const revision = mixed?.revision
    expect(mix(one, other)?.revision).toBe(revision)
    other.clear().dot(4, 4, PEN)
    expect(mix(one, other)).toMatchObject({ count: 2 })
    expect(mixed?.revision).not.toBe(revision)
    const next = mixed?.revision
    // Another drawing may have the revision of the one before.
    mix(new StrokeList().dot(1, 1, PEN), other)
    expect(mixed?.revision).not.toBe(next)
  })
})
