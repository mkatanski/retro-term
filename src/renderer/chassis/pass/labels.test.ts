import { describe, expect, it } from 'vitest'
import { computeLayout, type Rect } from '../layout'
import { FIXED_LABELS, LABEL_COUNT, computeLabels, packLabelAtlas } from './labels'

const SIZES = [
  { width: 720, height: 480 },
  { width: 720, height: 520 },
  { width: 1283, height: 861 },
  { width: 1900, height: 900 },
  { width: 3840, height: 2160 },
] as const

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const centreX = (rect: Rect): number => rect.x + rect.width / 2

describe('computeLabels', () => {
  it('CHASSIS-04 names the monitor RETRO-TERM and nothing else', () => {
    const labels = computeLabels(computeLayout({ width: 1283, height: 861 }), ['NEW', 'FIND'])
    expect(labels).toHaveLength(LABEL_COUNT)
    expect(labels.map((label) => label.text)).toEqual(['RETRO-TERM', 'BRT', 'GLOW', 'INT', 'PHOSPHOR', 'CH', 'NEW', 'FIND', '', '', ''])
    expect(labels.filter((label) => label.style === 'plate').map((label) => label.text)).toEqual(['RETRO-TERM'])
  })

  it.each(SIZES)('CHASSIS-01 keeps every label on bare metal at $width x $height', (size) => {
    const layout = computeLayout(size)
    const [plate, ...legends] = computeLabels(layout)
    const circleBox = (circle: { cx: number; cy: number; radius: number }): Rect => ({
      x: circle.cx - circle.radius,
      y: circle.cy - circle.radius,
      width: circle.radius * 2,
      height: circle.radius * 2,
    })
    const obstacles = [layout.recess, layout.vents, layout.speaker, ...layout.keys, ...layout.knobs.map(circleBox), ...layout.leds.map(circleBox), ...[layout.phosphorSwitch, layout.channelSwitch].flatMap(({ knob, lamps }) => [knob, ...lamps].map(circleBox))]
    if (plate === undefined) throw new Error('no plate label')
    expect(plate.rect.x).toBeGreaterThan(layout.plate.x)
    expect(plate.rect.y).toBeGreaterThan(layout.plate.y)
    expect(plate.rect.x + plate.rect.width).toBeLessThan(layout.plate.x + layout.plate.width)
    expect(plate.rect.y + plate.rect.height).toBeLessThan(layout.plate.y + layout.plate.height)
    for (const legend of legends) {
      expect(legend.rect.y + legend.rect.height).toBeLessThan(layout.body.y + layout.body.height - 3 * layout.scale)
      expect(legend.rect.x).toBeGreaterThan(layout.body.x)
      for (const obstacle of obstacles) expect(overlaps(legend.rect, obstacle)).toBe(false)
    }
  })

  it('CTRL-01 CTRL-10 centres each legend on its control: under the knobs, above the keys', () => {
    const layout = computeLayout({ width: 1283, height: 861 })
    const legends = computeLabels(layout).slice(1)
    layout.knobs.forEach((knob, index) => {
      const legend = legends[index]
      expect(legend && centreX(legend.rect)).toBeCloseTo(knob.cx, 6)
      expect(legend?.rect.y).toBeGreaterThan(knob.cy + knob.radius)
    })
    layout.keys.forEach((key, index) => {
      const legend = legends[FIXED_LABELS - 1 + index]
      expect(legend && centreX(legend.rect)).toBeCloseTo(centreX(key), 6)
      expect(legend && legend.rect.y + legend.rect.height).toBeLessThan(key.y)
    })
  })

  it('CHAN-08 CTRL-08 puts CH and PHOSPHOR under their switches', () => {
    for (const size of SIZES) {
      const layout = computeLayout(size)
      for (const [text, { knob }] of [['CH', layout.channelSwitch], ['PHOSPHOR', layout.phosphorSwitch]] as const) {
        const legend = computeLabels(layout).find((label) => label.text === text)
        expect(legend && centreX(legend.rect)).toBeCloseTo(knob.cx, 6)
        expect(legend?.rect.y).toBeGreaterThan(knob.cy + knob.radius)
      }
    }
  })

  it('CHAN-08 CTRL-01 CTRL-10 never makes a legend too small to read, however small the window', () => {
    for (const size of SIZES) {
      for (const { rect } of computeLabels(computeLayout(size)).slice(1)) expect(rect.height).toBeGreaterThanOrEqual(5.5)
    }
  })

  it('CHASSIS-01 keeps neighbouring key legends apart', () => {
    for (const size of SIZES) {
      const legends = computeLabels(computeLayout(size)).slice(FIXED_LABELS)
      legends.slice(1).forEach((legend, index) => {
        const previous = legends[index]
        expect(previous && previous.rect.x + previous.rect.width).toBeLessThan(legend.rect.x)
      })
    }
  })
})

describe('packLabelAtlas', () => {
  it.each([1, 2, 3])('gives every label its own whole-pixel cell at dpr %d', (dpr) => {
    const labels = computeLabels(computeLayout({ width: 1283, height: 861 }))
    const atlas = packLabelAtlas(labels, dpr)
    expect(atlas.cells).toHaveLength(LABEL_COUNT)
    atlas.cells.forEach((cell, index) => {
      for (const value of [cell.x, cell.y, cell.width, cell.height, cell.atlasX, cell.atlasY]) expect(Number.isInteger(value)).toBe(true)
      expect(cell.width).toBeGreaterThan(0)
      expect(cell.height).toBeGreaterThan(0)
      expect(cell.atlasX + cell.width).toBeLessThanOrEqual(atlas.width)
      expect(cell.atlasY + cell.height).toBeLessThanOrEqual(atlas.height)
      const label = labels[index]
      expect(label && Math.abs(cell.x - label.rect.x * dpr)).toBeLessThanOrEqual(0.5)
      expect(label && Math.abs(cell.width - label.rect.width * dpr)).toBeLessThanOrEqual(0.5)
      for (const other of atlas.cells.slice(index + 1)) {
        const a = { x: cell.atlasX, y: cell.atlasY, width: cell.width, height: cell.height }
        const b = { x: other.atlasX, y: other.atlasY, width: other.width, height: other.height }
        expect(overlaps(a, b)).toBe(false)
      }
    })
  })

  it('never returns an empty atlas', () => {
    const atlas = packLabelAtlas(computeLabels(computeLayout({ width: 1, height: 1 })), 1)
    expect(atlas.width).toBeGreaterThan(0)
    expect(atlas.height).toBeGreaterThan(0)
  })
})
