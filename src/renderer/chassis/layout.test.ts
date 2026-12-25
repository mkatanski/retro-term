import { describe, expect, it } from 'vitest'
import { computeLayout, MIN_WINDOW, type Circle, type Rect } from './layout'

const box = (item: Rect | Circle): Rect =>
  'cx' in item
    ? { x: item.cx - item.radius, y: item.cy - item.radius, width: item.radius * 2, height: item.radius * 2 }
    : item

const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe.each([
  ['minimum', MIN_WINDOW],
  ['reference', { width: 1283, height: 861 }],
  ['ultrawide', { width: 2560, height: 700 }],
  ['tall', { width: 760, height: 1400 }],
])('computeLayout at %s size', (_name, size) => {
  const layout = computeLayout(size)
  const channelSwitch: Circle = { ...layout.channelKnob, radius: layout.channelKnob.radius + 11.5 * layout.scale }
  const parts = [layout.recess, layout.plate, layout.vents, layout.speaker, channelSwitch, ...layout.knobs, ...layout.leds, ...layout.buttons, ...layout.screws].map(box)

  it('keeps every part inside the body', () => {
    for (const part of parts) expect(contains(layout.body, part)).toBe(true)
  })

  it('puts the screen inside the recess', () => {
    expect(contains(layout.recess, layout.screen)).toBe(true)
  })

  it('never lets two parts overlap', () => {
    parts.forEach((a, i) => {
      parts.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false))
    })
  })
})

it('CHAN-08 puts one lamp at each position of the channel switch, clockwise from the lower left', () => {
  const { channelKnob, channelLamps, scale } = computeLayout({ width: 1283, height: 861 })
  expect(channelLamps).toHaveLength(8)
  for (const lamp of channelLamps) {
    expect(Math.hypot(lamp.cx - channelKnob.cx, lamp.cy - channelKnob.cy)).toBeCloseTo(36.5 * scale, 5)
  }
  const [first, last] = [channelLamps[0], channelLamps[7]]
  expect(first?.cx).toBeLessThan(channelKnob.cx)
  expect(first?.cy).toBeGreaterThan(channelKnob.cy)
  expect(last?.cx).toBeGreaterThan(channelKnob.cx)
  expect(last?.cy).toBeCloseTo(first?.cy ?? Number.NaN, 5)
})

it('matches the proportions of the reference image', () => {
  const { screen, body } = computeLayout({ width: 1283, height: 861 })
  expect(screen.width / body.width).toBeCloseTo(1087 / 1229, 1)
  expect(screen.height / body.height).toBeCloseTo(588 / 807, 1)
})
