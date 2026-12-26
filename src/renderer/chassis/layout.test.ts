import { CHASSIS_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import {
  CHASSIS_MODES, computeLayout, housingAround, isThere, smallestWindow, TEXT_INSET,
  type ChassisForm, type ChassisPlan, type Circle, type Drawer, type Rect, type RotarySwitch, type Size,
} from './layout'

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

const withLamps = ({ knob }: RotarySwitch, scale: number): Circle => ({ ...knob, radius: isThere(knob) ? knob.radius + 11.5 * scale : 0 })

/** Everything that has a place of its own, without what is not there. */
const partsOf = (layout: ChassisPlan): readonly Rect[] => [
  layout.plate, layout.vents, layout.speaker, withLamps(layout.phosphorSwitch, layout.scale), withLamps(layout.channelSwitch, layout.scale),
  ...layout.knobs, ...layout.leds, ...layout.keys, ...layout.screws,
].filter(isThere).map(box)

const expectApart = (parts: readonly Rect[]): void => {
  parts.forEach((a, i) => {
    parts.slice(i + 1).forEach((b) => { expect(overlaps(a, b)).toBe(false) })
  })
}

const SIZES: readonly (readonly [string, Size])[] = [
  ['smallest', smallestWindow({ mode: 'housing', size: 1 })],
  ['reference', { width: 1283, height: 861 }],
  ['ultrawide', { width: 2560, height: 700 }],
  ['tall', { width: 810, height: 1400 }],
  ['large', { width: 3840, height: 2160 }],
]

describe.each(SIZES)('computeLayout at the %s size', (_name, size) => {
  const layout = computeLayout(size)

  it('APP-13 lets the body fill the window, with corners as round as macOS makes them', () => {
    expect(layout.body).toMatchObject({ x: 0, y: 0, ...size })
    expect(layout.body.radius).toBeGreaterThanOrEqual(16)
  })

  it('CHASSIS-08 gives every part that is there the size it has in the reference', () => {
    const reference = computeLayout({ width: 1283, height: 861 })
    expect(layout.scale).toBe(1)
    const sizes = (plan: ChassisPlan) => ({
      rects: [plan.plate, plan.vents, plan.speaker, ...plan.keys].map(({ width, height }) => [width, height]),
      circles: [...plan.knobs, ...plan.leds, ...plan.screws, plan.phosphorSwitch.knob, plan.channelSwitch.knob, ...plan.channelSwitch.lamps].map(({ radius }) => radius),
    })
    const [here, there] = [sizes(layout), sizes(reference)]
    here.rects.forEach((rect, index) => { if (rect[0] !== 0) expect(rect).toEqual(there.rects[index]) })
    here.circles.forEach((radius, index) => { if (radius !== 0) expect(radius).toBe(there.circles[index]) })
    const surround = ({ recess, screen }: ChassisPlan) => [screen.x, screen.y, screen.x - recess.x, screen.y - recess.y, recess.height - screen.height, screen.radius]
    expect(surround(layout)).toEqual(surround(reference))
  })

  it('CHASSIS-07 keeps knobs and lamps at the left, and keys and switches at the right', () => {
    const { speaker, keys, phosphorSwitch, channelSwitch, knobs, leds } = layout
    // Next to the grille, or where the grille would end when there is no room for one.
    const from = isThere(speaker) ? speaker.x : size.width - 28
    expect(from - channelSwitch.knob.cx).toBeCloseTo(60, 6)
    expect(from - phosphorSwitch.knob.cx).toBeCloseTo(150, 6)
    expect(keys.map(({ x }) => Math.round(from - x))).toEqual([396, 357, 318, 279, 240])
    if (isThere(speaker)) expect(size.width - speaker.x - speaker.width).toBeCloseTo(68, 6)
    expect(knobs.map(({ cx }) => Math.round(cx))).toEqual([88, 161, 234])
    if (leds.every(isThere)) expect(leds.map(({ cx }) => Math.round(cx))).toEqual([331, 357, 383, 409])
  })

  it('CHASSIS-01 keeps every part inside the body and apart from every other', () => {
    const parts = [layout.recess, ...partsOf(layout)]
    for (const part of parts) expect(contains(layout.body, part)).toBe(true)
    expectApart(parts)
    expect(contains(layout.recess, layout.screen)).toBe(true)
  })
})

describe('CHASSIS-08 a part has its size or is not there', () => {
  const at = (width: number, size = 1) => {
    const { speaker, leds, keys, vents, knobs, channelSwitch, scale } = computeLayout({ width, height: 1200 }, { mode: 'housing', size })
    expect(scale).toBe(size)
    expect([...knobs, channelSwitch.knob].every(isThere)).toBe(true)
    return { speaker: isThere(speaker), leds: leds.every(isThere), keys: keys.every(isThere), vents: isThere(vents) }
  }

  it.each([
    [1280, 1, { speaker: true, leds: true, keys: true, vents: true }],
    [1181, 1, { speaker: true, leds: true, keys: true, vents: true }],
    [1180, 1, { speaker: false, leds: true, keys: true, vents: true }],
    [859, 1, { speaker: false, leds: true, keys: true, vents: true }],
    [858, 1, { speaker: false, leds: false, keys: true, vents: true }],
    [1100, 1.5, { speaker: false, leds: false, keys: true, vents: false }],
    [1000, 1.5, { speaker: false, leds: true, keys: false, vents: false }],
    [720, 0.6, { speaker: true, leds: true, keys: true, vents: true }],
  ])('at %d pt and size %d', (width, size, there) => {
    expect(at(width, size)).toEqual(there)
  })

  it('says so of circles and of rectangles', () => {
    expect(isThere({ cx: 1, cy: 1, radius: 0 })).toBe(false)
    expect(isThere({ cx: 1, cy: 1, radius: 2 })).toBe(true)
    expect(isThere({ x: 0, y: 0, width: 0, height: 0 })).toBe(false)
    expect(isThere({ x: 0, y: 0, width: 5, height: 1 })).toBe(true)
  })
})

describe('CHASSIS-09 the size of the chassis', () => {
  it.each(CHASSIS_SIZES)('%d multiplies everything but the tube', (size) => {
    const window = { width: 2400, height: 1500 }
    const [one, other] = [computeLayout(window), computeLayout(window, { mode: 'housing', size })]
    expect(other.scale).toBe(size)
    expect(other.knobs[0].radius).toBeCloseTo(one.knobs[0].radius * size, 6)
    expect(other.speaker.width).toBeCloseTo(one.speaker.width * size, 6)
    expect(other.screen.x).toBeCloseTo(one.screen.x * size, 6)
    expect(window.width - other.screen.width).toBeCloseTo((window.width - one.screen.width) * size, 6)
  })

  it.each(CHASSIS_SIZES.flatMap((size) => CHASSIS_MODES.map((mode) => ({ size, mode }))))('$size in the form $mode has a smallest window with room for the settings', (form) => {
    const window = smallestWindow(form)
    const { scale, screen, body } = computeLayout(window, form)
    expect(scale).toBe(form.size)
    expect(screen.width - 2 * TEXT_INSET * scale).toBeGreaterThanOrEqual(588 - 1e-6)
    expect(screen.height - 2 * TEXT_INSET * scale).toBeGreaterThanOrEqual(340 - 1e-6)
    expect(contains(body, screen)).toBe(true)
  })

  it('has a smallest window of 802 x 631, and at 60 percent one below 720 x 520', () => {
    expect(smallestWindow({ mode: 'housing', size: 1 })).toEqual({ width: 802, height: 631 })
    expect(smallestWindow({ mode: 'housing', size: 0.6 })).toEqual({ width: 717, height: 515 })
    expect(smallestWindow({ mode: 'compact', size: 1 })).toEqual({ width: 709, height: 457 })
  })

  it('gives way only in a window that is too small for it', () => {
    const { scale } = computeLayout({ width: 760, height: 1000 })
    expect(scale).toBeLessThan(1)
    expect(scale).toBeGreaterThan(0.6)
    expect(computeLayout({ width: 1, height: 1 }).scale).toBe(0.6)
  })
})

describe.each([{ width: 709, height: 457 }, { width: 1100, height: 700 }, { width: 2560, height: 1440 }])('APP-14 the compact monitor at $width x $height', (size) => {
  const layout = computeLayout(size, { mode: 'compact', size: 1 })

  it('is the surround and the tube, and nothing else', () => {
    expect(layout.mode).toBe('compact')
    expect(layout.body).toMatchObject({ x: 0, y: 0, ...size })
    expect(layout.recess).toEqual(layout.body)
    expect(layout.body.radius).toBeGreaterThanOrEqual(16)
    expect(partsOf(layout)).toEqual([])
  })

  it('has the surround of the housing', () => {
    const { recess, screen } = computeLayout({ width: 1283, height: 861 })
    expect(layout.screen).toEqual({
      x: screen.x - recess.x, y: screen.y - recess.y, width: size.width - (recess.width - screen.width), height: size.height - (recess.height - screen.height), radius: screen.radius,
    })
  })
})

it('APP-14 takes the housing off a window so that the tube stays where it is', () => {
  for (const size of CHASSIS_SIZES) {
    const window = { width: 1400, height: 1000 }
    const { left, top, right, bottom } = housingAround(size)
    const [whole, bare] = [
      computeLayout(window, { mode: 'housing', size }),
      computeLayout({ width: window.width - left - right, height: window.height - top - bottom }, { mode: 'compact', size }),
    ]
    expect(bare.screen.width).toBeCloseTo(whole.screen.width, 6)
    expect(bare.screen.height).toBeCloseTo(whole.screen.height, 6)
    expect(bare.screen.x + left).toBeCloseTo(whole.screen.x, 6)
    expect(bare.screen.y + top).toBeCloseTo(whole.screen.y, 6)
  }
})

describe('APP-15 in full screen', () => {
  const size = { width: 1728, height: 1117 }
  const layout = computeLayout(size, { mode: 'full-screen', size: 1 })

  it('reaches every edge and corner of the display', () => {
    expect(contains(layout.body, { x: 0, y: 0, ...size })).toBe(true)
    expect(layout.body.radius).toBe(0)
    expect(layout.recess).toEqual(layout.body)
    expect(partsOf(layout)).toEqual([])
  })

  it('has as much tube as the compact monitor', () => {
    expect(layout.screen).toEqual(computeLayout(size, { mode: 'compact', size: 1 }).screen)
  })
})

describe('CTRL-11 the drawer', () => {
  const drawerAt = (size: Size, form: ChassisForm): Drawer => {
    const { drawer } = computeLayout(size, form)
    if (drawer === null) throw new Error('no drawer')
    return drawer
  }

  it('exists only where the housing does not', () => {
    expect(computeLayout({ width: 1283, height: 861 }).drawer).toBeNull()
    for (const mode of ['compact', 'full-screen'] as const) expect(computeLayout({ width: 1283, height: 861 }, { mode, size: 1 }).drawer).not.toBeNull()
  })

  it.each(CHASSIS_SIZES.flatMap((size) => [
    { size, mode: 'full-screen', window: { width: 1280, height: 800 } }, { size, mode: 'full-screen', window: { width: 2560, height: 1440 } },
    { size, mode: 'compact', window: smallestWindow({ mode: 'compact', size }) },
  ] as const))('at size $size in the form $mode lies at the lower edge, whole, with nothing overlapping', ({ size, mode, window }) => {
    const { place, panel } = drawerAt(window, { mode, size })
    expect(contains({ x: 0, y: 0, ...window }, place)).toBe(true)
    expect(place.y + place.height).toBe(window.height)
    expect(Math.abs(place.x - (window.width - place.width) / 2)).toBeLessThanOrEqual(0.5)
    for (const value of [place.x, place.width, place.height]) expect(Number.isInteger(value)).toBe(true)
    expect(panel.window).toEqual({ width: place.width, height: place.height })
    expect(panel.scale).toBe(size)
    const parts = partsOf(panel)
    for (const part of parts) expect(contains({ x: 0, y: 0, ...panel.window }, part)).toBe(true)
    expectApart(parts)
    expect([...panel.knobs, panel.channelSwitch.knob, panel.phosphorSwitch.knob].every(isThere)).toBe(true)
  })

  it('has every control and the name plate where there is room', () => {
    const { panel } = drawerAt({ width: 1728, height: 1117 }, { mode: 'full-screen', size: 1 })
    expect([panel.plate, panel.speaker, ...panel.keys, ...panel.leds].every(isThere)).toBe(true)
    expect(isThere(panel.vents)).toBe(false)
  })

  it('gives up the name plate before the keys', () => {
    const partsAt = (width: number): boolean[] => {
      const { panel } = drawerAt({ width, height: 700 }, { mode: 'compact', size: 1 })
      return [panel.keys.every(isThere), isThere(panel.plate)]
    }
    expect(partsAt(760)).toEqual([true, false])
    expect(partsAt(920)).toEqual([true, true])
  })

  it('has controls of the size that they have on the housing', () => {
    const housing = computeLayout({ width: 1728, height: 1117 })
    const { panel } = drawerAt({ width: 1728, height: 1117 }, { mode: 'full-screen', size: 1 })
    expect(panel.knobs.map(({ radius }) => radius)).toEqual(housing.knobs.map(({ radius }) => radius))
    expect(panel.speaker.width).toBe(housing.speaker.width)
    expect(panel.keys.map(({ width, height }) => [width, height])).toEqual(housing.keys.map(({ width, height }) => [width, height]))
  })
})

it('CHAN-08 puts one lamp at each position of the channel switch, clockwise from the lower left', () => {
  const { channelSwitch: { knob: channelKnob, lamps: channelLamps }, scale } = computeLayout({ width: 1283, height: 861 })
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

it('CTRL-08 gives the phosphor switch a lamp for each phosphor, on the same arc', () => {
  const { phosphorSwitch, channelSwitch } = computeLayout({ width: 1283, height: 861 })
  expect(phosphorSwitch.lamps).toHaveLength(5)
  expect(phosphorSwitch.lamps[2]?.cx).toBeCloseTo(phosphorSwitch.knob.cx, 5)
  const outer = ({ knob, lamps }: RotarySwitch) => [0, -1].map((index) => lamps.at(index)).map((lamp) => [(lamp?.cx ?? 0) - knob.cx, (lamp?.cy ?? 0) - knob.cy])
  outer(phosphorSwitch).flat().forEach((value, index) => { expect(value).toBeCloseTo(outer(channelSwitch).flat()[index] ?? Number.NaN, 5) })
})

it('matches the proportions of the reference image', () => {
  const { screen, body } = computeLayout({ width: 1283, height: 861 })
  expect(screen.width / body.width).toBeCloseTo(1087 / 1229, 1)
  expect(screen.height / body.height).toBeCloseTo(588 / 807, 1)
})
