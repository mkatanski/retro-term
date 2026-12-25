import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { STEADY_SIGNAL, type SignalState } from '../../contracts/signal'
import compositeWgsl from './composite.wgsl?raw'
import { COMPOSITE_FIELDS, COMPOSITE_FLOATS, packCompositeParams, type CompositeEnvironment } from './composite-params'
import { SCANLINE_DEPTH, brightnessGain, glowGain } from './crt-math'
import { ghostGain } from './burn-in'

const environment: CompositeEnvironment = { dpr: 2, headroom: 1, reducedMotion: false, place: { x: 0, y: 0 } }

function pack(settings: Partial<Settings> = {}, signal: Partial<SignalState> = {}, env: Partial<CompositeEnvironment> = {}): Record<string, number> {
  const data = new Float32Array(COMPOSITE_FLOATS)
  packCompositeParams(data, { ...DEFAULT_SETTINGS, ...settings }, { ...STEADY_SIGNAL, ...signal }, { ...environment, ...env })
  return Object.fromEntries(COMPOSITE_FIELDS.map((field, index) => [field, data[index] ?? Number.NaN]))
}

describe('packCompositeParams', () => {
  it('matches the Crt struct of composite.wgsl field by field', () => {
    const body = /struct Crt \{([^}]*)\}/.exec(compositeWgsl)?.[1] ?? ''
    const fields = [...body.matchAll(/^\s+(\w+): f32,/gm)].map((match) => match[1] ?? '').filter((name) => !name.startsWith('pad'))
    expect(fields).toEqual([...COMPOSITE_FIELDS])
    expect(COMPOSITE_FLOATS % 4).toBe(0)
    expect(COMPOSITE_FLOATS).toBeGreaterThanOrEqual(COMPOSITE_FIELDS.length)
  })

  it('at the defaults: unit beam, 8 px scanlines at 2x, a little interference', () => {
    const params = pack()
    expect(params.beam_gain).toBeCloseTo(brightnessGain(0.65), 6)
    expect(params.glow_gain).toBeCloseTo(glowGain(0.5, 1), 6)
    expect(params.scan_period).toBe(8)
    expect(params.scan_depth).toBeCloseTo(SCANLINE_DEPTH, 6)
    expect(params.jitter_px).toBeGreaterThan(0)
    expect(params.jitter_px).toBeLessThanOrEqual(2)
    expect(params.noise).toBeGreaterThan(0)
    expect(params.shape).toBe(1)
    expect(params.white).toBe(1)
    expect(params.grille).toBe(0)
  })

  it('effects off is crisp: no scanlines, glow, noise, jitter, colour fringes, tearing or rolling', () => {
    const params = pack({ effects: 'off', interference: 1, phosphor: 'color' }, { glitch: 1, roll: 0.4, noise: 1 })
    for (const field of ['scan_depth', 'glow_gain', 'noise', 'jitter_px', 'chroma_px', 'grille', 'tear', 'roll', 'hum', 'shape', 'deflection'] as const) {
      expect(params[field], field).toBe(0)
    }
    expect(params.beam_gain).toBeCloseTo(1, 6)
  })

  it('subtle is half strength with 30 % of the interference', () => {
    const full = pack({ interference: 1 })
    const subtle = pack({ effects: 'subtle', interference: 1 })
    expect(subtle.scan_depth).toBeCloseTo((full.scan_depth ?? 0) / 2, 6)
    expect(subtle.glow_gain).toBeCloseTo((full.glow_gain ?? 0) / 2, 6)
    expect(subtle.shape).toBe(0.5)
    expect(subtle.noise).toBeLessThan((full.noise ?? 0) * 0.3)
    expect(subtle.hum).toBe(0)
  })

  it('CRT-06: interference 0 leaves a still picture, and the director can still add snow', () => {
    const quiet = pack({ interference: 0 })
    expect(quiet.jitter_px).toBe(0)
    expect(quiet.noise).toBe(0)
    expect(pack({ interference: 0 }, { noise: 0.5 }).noise).toBeGreaterThan(0)
  })

  it('CRT-07 / FX-08: the hum bar adds at most 5 % and stops with reduced motion', () => {
    expect(pack().hum).toBeGreaterThan(0)
    expect(pack().hum).toBeLessThanOrEqual(0.05)
    expect(pack({}, {}, { reducedMotion: true }).hum).toBe(0)
  })

  it('FX-08: power on and off bend the picture only with effects on and motion allowed; else they are plain fades', () => {
    expect(pack().deflection).toBe(1)
    expect(pack({ effects: 'subtle' }).deflection).toBe(1)
    expect(pack({ effects: 'off' }).deflection).toBe(0)
    expect(pack({}, {}, { reducedMotion: true }).deflection).toBe(0)
  })

  it('only the colour tube has an aperture grille', () => {
    expect(pack({ phosphor: 'color' }).grille).toBeGreaterThan(0)
    expect(pack({ phosphor: 'green' }).grille).toBe(0)
  })

  it('passes signal faults and the display headroom through', () => {
    const params = pack({}, { glitch: 0.5, roll: 0.25 }, { headroom: 2.5, dpr: 1 })
    expect(params.tear).toBe(0.5)
    expect(params.roll).toBe(0.25)
    expect(params.white).toBe(2.5)
    expect(params.scan_period).toBe(4)
    expect(pack({}, {}, { headroom: 0.2 }).white).toBe(1)
  })

  it('TUBE-03: the coil moves and splits the picture as strongly as its field, and dims it for a moment', () => {
    expect(pack().coil).toBe(0)
    expect(pack().dip).toBe(0)
    const early = pack({}, { degauss: 1, degaussAge: 0 })
    const late = pack({}, { degauss: 0.2, degaussAge: 0.8 })
    expect(early.coil).toBe(1)
    expect(late.coil).toBeCloseTo(0.2, 6)
    expect(early.dip).toBeGreaterThan(late.dip ?? 0)
    expect(early.dip).toBeLessThan(0.7)
    expect(pack({ effects: 'subtle' }, { degauss: 1 }).coil).toBe(0.5)
  })

  it('TUBE-04: with effects off or reduced motion the coil only dims the picture', () => {
    for (const params of [pack({ effects: 'off' }, { degauss: 1 }), pack({}, { degauss: 1 }, { reducedMotion: true })]) {
      expect(params.coil).toBe(0)
      expect(params.dip).toBeGreaterThan(0.1)
      expect(params.dip).toBeLessThan(0.7)
    }
  })

  it('TUBE-01: the ghost is as strong as the setting and gone without effects', () => {
    expect(pack({ burnIn: 1 }).ghost).toBeCloseTo(ghostGain('amber', 1, 1), 6)
    expect(pack({ burnIn: 0 }).ghost).toBe(0)
    expect(pack({ burnIn: 1, effects: 'off' }).ghost).toBe(0)
  })

  it('LOAD-02: a loaded machine dims the beam by at most 3 %, half as much in subtle, not at all in off', () => {
    const share = (settings: Partial<Settings>, load: number): number => (pack(settings, { load }).beam_gain ?? 0) / (pack(settings).beam_gain ?? 1)
    expect(share({}, 0)).toBe(1)
    expect(share({}, 1)).toBeCloseTo(0.97, 6)
    expect(share({}, 0.5)).toBeCloseTo(0.985, 6)
    expect(share({ effects: 'subtle' }, 1)).toBeCloseTo(0.985, 6)
    expect(share({ effects: 'off' }, 1)).toBe(1)
  })

  it('GLASS-01: the glass is as dirty as the setting says, and clean without effects', () => {
    expect(pack({ glass: 0 }).dirt).toBe(0)
    expect(pack({ glass: 1 }).dirt).toBe(1)
    expect(pack({ glass: 1, effects: 'off' }).dirt).toBe(0)
  })

  it('GLASS-02: the reflection moves against the window, by at most 6 % of the glass width across the display', () => {
    const at = (x: number, y: number, more: Partial<CompositeEnvironment> = {}, glass = 1): [number, number] => {
      const { slide_x: slideX = Number.NaN, slide_y: slideY = Number.NaN } = pack({ glass }, {}, { ...more, place: { x, y } })
      return [slideX, slideY]
    }
    expect(at(0, 0)).toEqual([0, 0])
    expect(at(1, 0)[0]).toBeLessThan(-0.01)
    expect(at(0, 1)[1]).toBeLessThan(-0.005)
    const [left, top] = at(-1, -1)
    const [right, bottom] = at(1, 1)
    expect(Math.hypot(right - left, bottom - top)).toBeLessThanOrEqual(0.06)
    expect(at(5, 0)).toEqual(at(1, 0))
    expect(at(1, 1, { reducedMotion: true })).toEqual([0, 0])
    expect(at(1, 1, {}, 0)).toEqual([0, 0])
  })
})
