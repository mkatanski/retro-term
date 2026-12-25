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

  it('keeps the last place of a second for the bell when an effect is only for show', () => {
    const gate = createFlashGate()
    expect(gate.allowShow(1)).toBe(true)
    expect(gate.allowShow(1.1)).toBe(false)
    expect(gate.allowShow(1.4)).toBe(true)
    expect(gate.allowShow(1.8)).toBe(false)
    expect(gate.allow(1.8)).toBe(true)
    expect(gate.allowShow(2.2)).toBe(false)
  })
})

describe('booking a flash that happens in any case (NFR-08)', () => {
  it('gives the present moment when nothing else is going on', () => {
    expect(createFlashGate().book(5)).toBe(5)
  })

  it('waits until the flash before it is over', () => {
    const gate = createFlashGate()
    gate.allow(1)
    expect(gate.book(1.1)).toBeCloseTo(1.35)
  })

  it('waits until a full second has room again, and lets nothing in before it', () => {
    const gate = createFlashGate()
    for (const t of [1, 1.4, 1.8]) expect(gate.allow(t)).toBe(true)
    const booked = gate.book(1.85)
    expect(booked).toBeGreaterThan(2)
    expect(booked).toBeLessThan(2.2)
    expect(gate.allow(booked - 0.01)).toBe(false)
    expect(gate.allowShow(booked - 0.01)).toBe(false)
    expect(gate.allowText(booked - 0.01)).toBe(false)
    expect(gate.allow(booked + 0.1)).toBe(false)
    expect(gate.allow(booked + 0.36)).toBe(true)
  })

  it('keeps everything else away from what goes up and down by itself for a while', () => {
    const gate = createFlashGate()
    expect(gate.book(1, 1)).toBe(1)
    for (const t of [1.4, 1.8, 1.99]) expect([gate.allow(t), gate.allowShow(t), gate.allowText(t)]).toEqual([false, false, false])
    expect(gate.allow(2.01)).toBe(true)
    expect(gate.allow(2.4)).toBe(true)
    expect(gate.allow(2.8)).toBe(false)
  })

  it('lets such a thing begin with at most one flash in the second before', () => {
    const [one, two] = [createFlashGate(), createFlashGate()]
    one.allow(1)
    expect(one.book(1.5, 1)).toBe(1.5)
    two.allow(1)
    two.allow(1.4)
    const booked = two.book(1.8, 1)
    expect(booked).toBeGreaterThan(2)
    expect(booked).toBeLessThan(2.1)
  })

  it('never puts more than three into a second, whoever else asks', () => {
    const gate = createFlashGate()
    const starts: number[] = []
    for (let ms = 0; ms < 20_000; ms += 1) {
      const t = ms / 1000
      if (gate.allow(t)) starts.push(t)
      if (ms % 3100 === 500) starts.push(gate.book(t))
    }
    starts.forEach((time) => expect(starts.filter((other) => other >= time && other <= time + 1).length).toBeLessThanOrEqual(3))
  })
})
