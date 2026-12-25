import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { createCellGrid } from '../contracts/cell-grid'
import { PLAIN_SCENE, type RenderInput } from '../contracts/render'
import { STEADY_SIGNAL } from '../contracts/signal'
import { FRAME_FLOATS, packFrame } from './frame-uniforms'
import frameWgsl from './frame.wgsl?raw'
import { PHOSPHORS } from './phosphor'

const SIZES = { f32: 1, vec2f: 2, vec4f: 4 } as const

/** Offsets in floats, computed from the shader source with WGSL alignment rules. */
function wgslOffsets(source: string): { offsets: Map<string, number>; size: number } {
  const offsets = new Map<string, number>()
  let cursor = 0
  for (const [, name = '', type = ''] of source.matchAll(/^\s+(\w+): (f32|vec2f|vec4f),/gm)) {
    const size = SIZES[type as keyof typeof SIZES]
    cursor = Math.ceil(cursor / size) * size
    offsets.set(name, cursor)
    cursor += size
  }
  return { offsets, size: cursor }
}

const input: RenderInput = {
  time: 12.5,
  grid: createCellGrid(2, 2),
  cursor: { col: 0, row: 0, visible: true, style: 'block', blink: true, focused: true, movedAt: 0 },
  settings: { ...DEFAULT_SETTINGS, phosphor: 'green', effects: 'subtle', sound: true, glow: 0.25 },
  signal: { ...STEADY_SIGNAL, glitch: 0.5, flicker: 0.75, degauss: 0.375, degaussAge: 0.5, load: 0.25 },
  leds: { power: 1, activity: 0.5, fault: 0.25, call: 0.125 },
  reducedMotion: false,
  ...PLAIN_SCENE,
  place: { x: 0.5, y: -0.25 },
  controls: { pressedButton: 2, plateIn: false, highlighted: 'speaker' },
}

describe('packFrame', () => {
  const layout = computeLayout({ width: 1200, height: 800 })
  const { offsets, size } = wgslOffsets(frameWgsl)
  const data = new Float32Array(FRAME_FLOATS)
  packFrame(data, layout, 2, input, { dt: 0.25, frameIndex: 9 })
  const at = (name: string, component = 0): number | undefined => data[(offsets.get(name) ?? Number.NaN) + component]

  it('has the size of the WGSL struct', () => {
    expect(size).toBe(FRAME_FLOATS)
  })

  it.each([
    ['window', 0, 2400],
    ['dpr', 0, 2],
    ['time', 0, 12.5],
    ['dt', 0, 0.25],
    ['frame_index', 0, 9],
    ['glow', 0, 0.25],
    ['effects', 0, 0.5],
    ['monochrome', 0, 1],
    ['power', 0, 1],
    ['glitch', 0, 0.5],
    ['flicker', 0, 0.75],
    ['active_button', 0, 2],
    ['pressed_button', 0, 2],
    ['sound', 0, 1],
    ['leds', 1, 0.5],
    ['knobs', 1, 0.25],
    ['leds', 3, 0.125],
    ['highlighted', 0, 9],
    ['degauss', 0, 0.375],
    ['degauss_age', 0, 0.5],
    ['load', 0, 0.25],
    ['glass', 1, 0.5],
    ['glass', 2, -0.25],
  ])('puts %s[%i] where the shader reads it', (name, component, expected) => {
    expect(at(name, component)).toBe(expected)
  })

  it('converts the screen rect to device px', () => {
    expect(at('screen', 2)).toBeCloseTo(layout.screen.width * 2, 2)
  })

  it('writes the phosphor colours', () => {
    expect(at('text_color', 1)).toBeCloseTo(PHOSPHORS.green.text[1], 5)
    expect(at('decay', 1)).toBeCloseTo(PHOSPHORS.green.decay[1], 5)
  })
})
