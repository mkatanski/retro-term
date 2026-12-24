import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import type { ControlId } from '../../contracts/render'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { brightnessGain } from '../../gpu/crt/crt-math'
import { PHOSPHORS } from '../../gpu/phosphor'
import chassisWgsl from './chassis.wgsl?raw'
import { DYNAMICS_FLOATS, packDynamics, type DynamicsInput } from './dynamics'
import { knobPointer } from './parts'
import { vec4StructLayout } from './wgsl-struct'

const base: DynamicsInput = {
  settings: DEFAULT_SETTINGS,
  leds: { power: 1, activity: 0.5, fault: 0.25 },
  controls: { pressedButton: -1, highlighted: null },
  signal: STEADY_SIGNAL,
}

const { offsets, size } = vec4StructLayout(chassisWgsl, 'Dynamics')

function pack(input: DynamicsInput): (name: string, index?: number) => number[] {
  const data = new Float32Array(DYNAMICS_FLOATS)
  packDynamics(data, input)
  return (name, index = 0) => {
    const offset = offsets.get(name)
    if (offset === undefined) throw new Error(`no field ${name}`)
    return [...data.subarray(offset + index * 4, offset + index * 4 + 4)]
  }
}

describe('packDynamics', () => {
  it('is exactly as large as the Dynamics struct in chassis.wgsl', () => {
    expect(size).toBe(DYNAMICS_FLOATS)
  })

  it('CTRL-01 turns each knob value into its pointer direction', () => {
    const at = pack({ ...base, settings: { ...DEFAULT_SETTINGS, brightness: 0.6, glow: 0.4, interference: 0.2 } })
    ;[0.6, 0.4, 0.2].forEach((value, index) => {
      const [x, y] = knobPointer(value)
      const [px, py, highlight] = at('pointers', index)
      expect(px).toBeCloseTo(x, 6)
      expect(py).toBeCloseTo(y, 6)
      expect(highlight).toBe(0)
    })
  })

  it('CTRL-02 lights exactly the key of the active phosphor', () => {
    const lit = (phosphor: typeof DEFAULT_SETTINGS.phosphor): number[] => {
      const at = pack({ ...base, settings: { ...DEFAULT_SETTINGS, phosphor } })
      return [0, 1, 2, 3].map((index) => at('keys', index)[0] ?? Number.NaN)
    }
    expect(lit('color')).toEqual([1, 0, 0, 0])
    expect(lit('ice')).toEqual([0, 1, 0, 0])
    expect(lit('green')).toEqual([0, 0, 1, 0])
    expect(lit('amber')).toEqual([0, 0, 0, 1])
  })

  it('CTRL-02 presses only the held key, and none for -1 or a bad index', () => {
    const pressed = (pressedButton: number): number[] => {
      const at = pack({ ...base, controls: { pressedButton, highlighted: null } })
      return [0, 1, 2, 3].map((index) => at('keys', index)[1] ?? Number.NaN)
    }
    expect(pressed(2)).toEqual([0, 0, 1, 0])
    expect(pressed(-1)).toEqual([0, 0, 0, 0])
    expect(pressed(9)).toEqual([0, 0, 0, 0])
  })

  it('CTRL-03 CTRL-04 CTRL-05 passes lamp brightness through, clamped to 0..1', () => {
    expect(pack(base)('lamps')).toEqual([1, 0.5, 0.25, 0])
    expect(pack({ ...base, leds: { power: 4, activity: -1, fault: Number.NaN } })('lamps')).toEqual([1, 0, 0, 0])
  })

  it('CTRL-06 lights the speaker only while sound is on', () => {
    expect(pack(base)('speaker')[0]).toBe(0)
    expect(pack({ ...base, settings: { ...DEFAULT_SETTINGS, sound: true } })('speaker')[0]).toBe(1)
  })

  it.each<[ControlId, string, number]>([
    ['knob-brightness', 'pointers', 0],
    ['knob-glow', 'pointers', 1],
    ['knob-interference', 'pointers', 2],
    ['button-color', 'keys', 0],
    ['button-ice', 'keys', 1],
    ['button-green', 'keys', 2],
    ['button-amber', 'keys', 3],
  ])('highlights only %s when it is under the pointer or focused', (highlighted, field, index) => {
    const at = pack({ ...base, controls: { pressedButton: -1, highlighted } })
    const flags = [
      ...[0, 1, 2].map((knob) => at('pointers', knob)[2]),
      ...[0, 1, 2, 3].map((key) => at('keys', key)[2]),
      at('speaker')[1],
    ]
    expect(flags.filter((flag) => flag === 1)).toHaveLength(1)
    expect(at(field, index)[2]).toBe(1)
  })

  it('CRT-08 the bare raster lights the chassis even when no text does', () => {
    const at = pack(base)
    const gain = brightnessGain(DEFAULT_SETTINGS.brightness)
    PHOSPHORS.amber.rasterCentre.forEach((channel, index) => {
      expect(at('raster_centre')[index]).toBeCloseTo(channel * gain, 6)
    })
    PHOSPHORS.amber.rasterEdge.forEach((channel, index) => {
      expect(at('raster_edge')[index]).toBeCloseTo(channel * gain, 6)
    })
    // The weight of the text's light is in the free component.
    expect(at('raster_centre')[3]).toBeCloseTo(gain, 6)
  })

  it('CTRL-01 the light on the chassis follows the brightness knob and dies with the tube', () => {
    const sum = (input: DynamicsInput): number => pack(input)('raster_centre').reduce((total, value) => total + value, 0)
    expect(sum({ ...base, settings: { ...DEFAULT_SETTINGS, brightness: 1 } })).toBeGreaterThan(sum(base))
    expect(sum({ ...base, signal: { ...STEADY_SIGNAL, power: 0.5 } })).toBeLessThan(sum(base))
    expect(sum({ ...base, signal: { ...STEADY_SIGNAL, power: 0 } })).toBe(0)
    expect(sum({ ...base, signal: { ...STEADY_SIGNAL, collapse: 1 } })).toBe(0)
  })

  it('FX-04 a bell flash lights the chassis too', () => {
    const flash = pack({ ...base, signal: { ...STEADY_SIGNAL, flash: 0.35 } })('raster_edge')
    expect(flash[0]).toBeGreaterThan(pack(base)('raster_edge')[0] ?? Number.NaN)
  })

  it('highlights the speaker, and nothing when no control is highlighted', () => {
    expect(pack({ ...base, controls: { pressedButton: -1, highlighted: 'speaker' } })('speaker')[1]).toBe(1)
    const at = pack(base)
    expect(at('speaker')[1]).toBe(0)
    expect(at('keys', 3)[2]).toBe(0)
  })
})
