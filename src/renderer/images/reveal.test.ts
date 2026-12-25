import { describe, expect, it } from 'vitest'
import { Reveal, revealSeconds } from './reveal'

describe('Reveal (IMG-04)', () => {
  it('takes 1.2 to 2.5 seconds, longer for higher pictures', () => {
    expect(revealSeconds(1)).toBe(1.2)
    expect(revealSeconds(8)).toBe(1.2)
    expect(revealSeconds(200)).toBe(2.5)
    expect(revealSeconds(19)).toBeGreaterThan(1.2)
    expect(revealSeconds(19)).toBeLessThan(2.5)
  })

  it('draws line by line from the moment the picture is first seen', () => {
    const reveal = new Reveal()
    expect(reveal.isRunning(100)).toBe(false)
    expect(reveal.at(100, 8, 0)).toBe(0)
    expect(reveal.at(100.6, 8, 0)).toBeCloseTo(0.5)
    expect(reveal.isRunning(100.6)).toBe(true)
    expect(reveal.at(101.3, 8, 0)).toBe(1)
    expect(reveal.isRunning(101.3)).toBe(false)
  })

  it('goes on while the picture is out of sight', () => {
    const reveal = new Reveal()
    reveal.at(0, 8, 0)
    expect(reveal.at(5, 8, 0)).toBe(1)
  })

  it('starts at the first line in view, not somewhere above the screen', () => {
    const reveal = new Reveal()
    expect(reveal.at(0, 10, 0.75)).toBe(0.75)
    expect(reveal.at(0.65, 10, 0)).toBeGreaterThan(0.75)
    expect(reveal.at(3, 10, 0)).toBe(1)
  })

  it('can be over at once, and stays over', () => {
    const reveal = new Reveal()
    reveal.finish()
    expect(reveal.at(0, 10, 0)).toBe(1)
    expect(reveal.isRunning(0)).toBe(false)
  })
})
