import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { STEADY_SIGNAL, type SignalState } from '../../contracts/signal'
import compositeWgsl from './composite.wgsl?raw'
import { COMPOSITE_FIELDS, COMPOSITE_FLOATS, packCompositeParams, type CompositeEnvironment } from './composite-params'
import { SCANLINE_DEPTH, brightnessGain, glowGain } from './crt-math'

const environment: CompositeEnvironment = { dpr: 2, headroom: 1, reducedMotion: false }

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
})
