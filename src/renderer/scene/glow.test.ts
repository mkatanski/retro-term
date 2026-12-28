import { describe, expect, it } from 'vitest'
import { LightPile, TEXT_GLOW, glowOfStroke, lightOfGlow } from './glow'

describe('NFR-08 light as the tube shows it', () => {
  it('a faint stroke has less than its share, one of light 1 is as bright as text, and a hot one brighter', () => {
    expect(glowOfStroke(0)).toBe(0)
    expect(glowOfStroke(0.5) / TEXT_GLOW).toBeCloseTo(0.36, 2)
    expect(glowOfStroke(1)).toBeCloseTo(TEXT_GLOW)
    expect(glowOfStroke(2)).toBeGreaterThan(TEXT_GLOW + 0.3)
  })

  it('finds the stroke for a light', () => {
    for (const light of [0, 0.1, 0.5, 1, 1.4, 2]) expect(lightOfGlow(glowOfStroke(light))).toBeCloseTo(light, 6)
    expect(lightOfGlow(-1)).toBe(0)
  })

  it('what lies upon each other does not add up: the brightest shows, and the next one beside it', () => {
    const pile = new LightPile(2)
    const lightOf = (tile: number, ...others: readonly LightPile[]): number => LightPile.lightOf([pile, ...others], tile, 100)
    for (let layer = 0; layer < 3; layer += 1) pile.add(1, 100, 0.3)
    expect(lightOf(1)).toBeCloseTo(30)
    pile.add(1, 20, 0.8)
    expect(lightOf(1)).toBeCloseTo(20 * 0.8 + 80 * 0.3)
    expect(lightOf(0)).toBe(0)
    const other = new LightPile(2)
    other.add(1, 50, 0.8)
    expect(lightOf(1, other)).toBeCloseTo(70 * 0.8 + 30 * 0.3)
    const both = new LightPile(2)
    expect([both.copy(1, pile, other), both.copy(0, pile, other)]).toEqual([true, false])
    pile.clear()
    expect([lightOf(1), lightOf(1, both), lightOf(1, other)].map((light) => Math.round(light))).toEqual([0, 65, 40])
  })

  it('a panel upon a ground that is a little darker counts by its own light', () => {
    for (const [panel, ground] of [[0.29, 0.18], [0.8, 0.7], [0.5, 0.49], [1.1, 1]] as const) {
      const pile = new LightPile(1)
      for (const glow of [panel, ground, ground, ground]) pile.add(0, 100, glow)
      expect(LightPile.lightOf([pile], 0, 100) / 100).toBeCloseTo(panel, 2)
    }
  })

  it('what lies side by side does add up', () => {
    const pile = new LightPile(1)
    pile.add(0, 10, 0.8)
    pile.add(0, 25, 0.2)
    expect(LightPile.lightOf([pile], 0, 100)).toBeCloseTo(13)
  })
})
