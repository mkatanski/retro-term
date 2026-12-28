import { describe, expect, it } from 'vitest'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { Brush } from './brush'
import { fillRect } from './fill'
import { FlashGuard } from './flash-guard'

const SCREEN = { width: 1140, height: 640 }
const METRICS: GridMetrics = { cols: 108, rows: 28, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }
const FRAME = 1 / 60
const WHOLE = { x: 0, y: 0, ...SCREEN }

type Draw = (t: number, brush: Brush) => void

/** Runs a guard over what `draw` draws and returns, frame by frame, the light at this point of the screen. */
function lightOver(seconds: number, draw: Draw, { x, y } = { x: 300, y: 300 }, guard = new FlashGuard()): { t: number; light: number }[] {
  const brush = new Brush()
  return Array.from({ length: Math.round(seconds / FRAME) }, (_, index) => {
    const t = 10 + index * FRAME
    brush.begin(SCREEN.width, SCREEN.height)
    brush.clipTo({ left: 0, top: 0, right: SCREEN.width, bottom: SCREEN.height })
    draw(t, brush)
    guard.begin(METRICS, true)
    guard.hold(t, brush)
    let light = 0
    for (let at = 0; at < brush.count * STROKE_FLOATS; at += STROKE_FLOATS) {
      const [x0 = 0, y0 = 0, x1 = 0, , width = 0, lit = 0] = brush.strokes.subarray(at, at + 6)
      if (x >= x0 - width / 2 && x <= x1 + width / 2 && Math.abs(y - y0) <= width / 2) light = Math.max(light, lit)
    }
    return { t, light }
  })
}

/** Pairs of a rise and a fall by a tenth of the brightest light or more, by the time of the rise (WCAG 2.3.1). */
function flashes(frames: readonly { t: number; light: number }[]): number[] {
  const rises: number[] = []
  let isUp = false
  let extreme = 0
  for (const { t, light } of frames) {
    if (isUp ? light > extreme : light < extreme) extreme = light
    if (!isUp && light - extreme >= 0.13) {
      rises.push(t)
      isUp = true
      extreme = light
    } else if (isUp && extreme - light >= 0.13) {
      isUp = false
      extreme = light
    }
  }
  return rises
}
const mostPerSecond = (times: readonly number[]): number => Math.max(0, ...times.map((time) => times.filter((other) => other >= time && other < time + 1).length))

const strobe = (hertz: number, { x, y, width, height } = WHOLE): Draw => (t, brush) => {
  if (Math.floor(t * hertz * 2) % 2 === 0) fillRect(brush, x, y, width, height, 1, 1)
}

describe('NFR-08 large lit surfaces', () => {
  it.each([4, 7, 15, 30])('a program that switches the whole screen on and off at %i Hz makes at most three flashes a second', (hertz) => {
    const found = flashes(lightOver(4, strobe(hertz)))
    expect(found.length).toBeGreaterThan(3)
    expect(mostPerSecond(found)).toBeLessThanOrEqual(3)
  })

  it('counts each place by itself: halves that take turns do not hide each other', () => {
    const half = { ...WHOLE, width: SCREEN.width / 2 }
    const turns: Draw = (t, brush) => { strobe(8, Math.floor(t * 16) % 2 === 0 ? half : { ...half, x: half.width })(Math.floor(t * 16) % 2 === 0 ? t : t - 1 / 16, brush) }
    for (const x of [100, 1000]) expect(mostPerSecond(flashes(lightOver(4, turns, { x, y: 300 })))).toBeLessThanOrEqual(3)
  })

  it('holds a quarter of a ten degree field, too, not only the whole screen', () => {
    expect(mostPerSecond(flashes(lightOver(4, strobe(10, { x: 230, y: 230, width: 150, height: 150 }))))).toBeLessThanOrEqual(3)
  })

  it('leaves a surface alone that blinks twice a second', () => {
    const plain = lightOver(4, strobe(2)).map(({ light }) => light)
    expect(new Set(plain)).toEqual(new Set([0, 1]))
    expect(flashes(lightOver(4, strobe(2)))).toHaveLength(8)
  })

  it('leaves alone what is small, however fast it changes', () => {
    const small = { x: 290, y: 290, width: 30, height: 30 }
    expect(flashes(lightOver(2, strobe(15, small)))).toHaveLength(30)
  })

  it('leaves alone what moves across the screen, a large thing too', () => {
    const ship: Draw = (t, brush) => { fillRect(brush, ((t - 10) * 600) % SCREEN.width, 200, 200, 200, 1, 1) }
    for (const { light } of lightOver(3, ship)) expect([0, 1]).toContain(light)
  })

  it('leaves the rest of the picture as it is while it holds one place', () => {
    const both: Draw = (t, brush) => {
      strobe(12, { x: 0, y: 0, width: 300, height: 300 })(t, brush)
      fillRect(brush, 800, 400, 200, 200, 1, 0.7)
    }
    for (const { light } of lightOver(3, both, { x: 900, y: 500 })) expect(light).toBeCloseTo(0.7, 5)
  })

  it('says when to look again while it holds something, and gives the light back then', () => {
    const guard = new FlashGuard()
    const brush = new Brush()
    const frame = (t: number, isOn: boolean): { retry: number; light: number } => {
      brush.begin(SCREEN.width, SCREEN.height)
      if (isOn) fillRect(brush, 0, 0, SCREEN.width, SCREEN.height, 1, 1)
      guard.begin(METRICS, true)
      const retry = guard.hold(t, brush)
      return { retry, light: brush.strokes[5] ?? 0 }
    }
    expect(frame(0, true)).toEqual({ retry: Number.POSITIVE_INFINITY, light: 1 })
    frame(0.1, false)
    const held = frame(0.2, true)
    expect(held.light).toBeLessThan(0.15)
    expect(held.retry).toBeGreaterThan(0.2)
    expect(held.retry).toBeLessThanOrEqual(0.5)
    expect(frame(held.retry, true)).toEqual({ retry: Number.POSITIVE_INFINITY, light: 1 })
  })

  it('asks for a place among all other flashes when a large part of the screen lights up at once', () => {
    const asked: number[] = []
    let may = false
    const guard = new FlashGuard((t) => {
      asked.push(t)
      return may
    })
    const refused = lightOver(0.5, (_, brush) => { fillRect(brush, 0, 0, SCREEN.width, SCREEN.height, 1, 1) }, undefined, guard)
    expect(Math.max(...refused.map(({ light }) => light))).toBeLessThan(0.15)
    expect(asked.length).toBeGreaterThan(2)
    may = true
    expect(lightOver(0.5, (_, brush) => { fillRect(brush, 0, 0, SCREEN.width, SCREEN.height, 1, 1) }, undefined, guard).at(-1)?.light).toBe(1)
    asked.length = 0
    lightOver(0.5, (_, brush) => { fillRect(brush, 250, 250, 100, 100, 1, 1) }, undefined, new FlashGuard((t) => asked.push(t) > 0))
    expect(asked).toEqual([])
  })

  it('counts plates of text, and holds them', () => {
    const guard = new FlashGuard()
    const brush = new Brush()
    const held: boolean[] = []
    const [inside, outside] = [10 * METRICS.cols + 20, 20 * METRICS.cols + 100]
    for (let index = 0; index < 120; index += 1) {
      brush.begin(SCREEN.width, SCREEN.height)
      guard.begin(METRICS, true)
      const isOn = index % 4 < 2
      for (let cell = 0; isOn && cell < METRICS.cols * 25; cell += 1) if (cell % METRICS.cols < 60) guard.addCell(cell, 200, 0.65, 1, 0)
      guard.hold(index * FRAME, brush)
      if (isOn) held.push(guard.isDimmed(inside))
      expect(guard.isDimmed(outside)).toBe(false)
    }
    // Two frames for each time it lights up, and at most three times a second.
    expect(held.filter((isHeld) => !isHeld).length / 2).toBeLessThanOrEqual(6)
    expect(held.filter(Boolean).length).toBeGreaterThan(20)
  })

  it('counts what is uncovered: text of the terminal, and an area behind which there may be pictures', () => {
    for (const [glow, opaque] of [[0.65, false], [0, true]] as const) {
      const guard = new FlashGuard(() => false)
      const brush = new Brush()
      const [on, off] = [{ hidden: true, opaque }, { hidden: false, opaque: false }]
      const frame = (index: number, is: typeof on | typeof off, was: typeof on | typeof off): number => {
        brush.begin(SCREEN.width, SCREEN.height)
        guard.begin(METRICS, true)
        for (let cell = 0; cell < METRICS.cols * METRICS.rows; cell += 1) {
          guard.addHidden(cell, 200, is, was)
          guard.addTerminal(cell, 200, { ink: 0, paper: glow, cover: 0 }, is.hidden, was.hidden)
        }
        return guard.hold(index * FRAME, brush)
      }
      expect(frame(0, on, off)).toBe(Number.POSITIVE_INFINITY)
      expect(guard.isHeld(0)).toBe(false)
      expect(frame(1, off, on)).toBeLessThan(1)
      expect(guard.isHeld(0)).toBe(true)
      // The whole screen is another one: nobody has seen what was there.
      guard.reset()
      frame(2, off, on)
      expect(guard.isHeld(0)).toBe(false)
    }
  })
})
