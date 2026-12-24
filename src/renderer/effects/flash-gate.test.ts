import { describe, expect, it } from 'vitest'
import { createFlashGate } from './flash-gate'

describe('flash gate (NFR-08)', () => {
  it('lets the first flash through and refuses one while it is still showing', () => {
    const gate = createFlashGate()
    expect(gate.allow(10)).toBe(true)
    expect(gate.allow(10.1)).toBe(false)
    expect(gate.allow(10.4)).toBe(true)
  })

  it('never allows more than three within a second, however often it is asked', () => {
    const gate = createFlashGate()
    const allowed: number[] = []
    for (let ms = 0; ms < 10_000; ms += 1) if (gate.allow(ms / 1000)) allowed.push(ms / 1000)
    allowed.forEach((time) => expect(allowed.filter((other) => other >= time && other <= time + 1).length).toBeLessThanOrEqual(3))
    expect(allowed.length).toBeGreaterThan(20)
  })

  it('lets text flash at most once a second, and only when nothing else does', () => {
    const gate = createFlashGate()
    expect(gate.allowText(1)).toBe(true)
    expect(gate.allowText(1.9)).toBe(false)
    expect(gate.allowText(2.1)).toBe(true)
    expect(gate.allow(3.2)).toBe(true)
    expect(gate.allowText(3.6)).toBe(false)
  })

  it('counts text with the rest, but text never holds up a bell', () => {
    const gate = createFlashGate()
    expect(gate.allowText(1)).toBe(true)
    expect(gate.allow(1.05)).toBe(true)
    expect(gate.allow(1.45)).toBe(true)
    expect(gate.allow(1.85)).toBe(false)
    expect(gate.allow(2.1)).toBe(true)
  })
})
