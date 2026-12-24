import { describe, expect, it } from 'vitest'
import {
  AFTERGLOW_CUTOFF,
  BLOOM_WEIGHTS,
  SCANLINE_DEPTH,
  TAIL_KNEE,
  bloomMipSizes,
  bloomWeights,
  brightnessGain,
  decayLight,
  effectiveInterference,
  glowGain,
  jitterPoints,
  lerpFactors,
  noiseAmplitude,
  scanlinePeriod,
  scanlineProfile,
  srgbEncode,
  toneCurve,
  toneMap,
} from './crt-math'

const steps = (value: number, total: number, count: number, tau: number): number => {
  let v = value
  for (let i = 0; i < count; i += 1) v = decayLight(v, total / count, tau)
  return v
}

describe('decayLight (CRT-05)', () => {
  it('is exponential while the light is above the knee', () => {
    expect(decayLight(1, 0.09, 0.09)).toBeCloseTo(Math.exp(-1), 10)
    expect(decayLight(0.8, 0.02, 0.05)).toBeCloseTo(0.8 * Math.exp(-0.4), 10)
  })

  it('does not change anything in zero time and never grows', () => {
    expect(decayLight(0.7, 0, 0.09)).toBe(0.7)
    for (const v of [1.5, 1, 0.3, TAIL_KNEE, 0.01]) expect(decayLight(v, 0.008, 0.07)).toBeLessThan(v)
  })

  it('is the same at 60 and 120 Hz and in one long step', () => {
    for (const start of [2, 1, 0.2, TAIL_KNEE, 0.02]) {
      for (const total of [0.05, 0.2, 0.6]) {
        const once = decayLight(start, total, 0.09)
        expect(steps(start, total, Math.round(total * 60), 0.09)).toBeCloseTo(once, 9)
        expect(steps(start, total, Math.round(total * 120), 0.09)).toBeCloseTo(once, 9)
      }
    }
  })

  it('passes the knee without a kink and continues as a slow tail', () => {
    const tau = 0.09
    const toKnee = tau * Math.log(1 / TAIL_KNEE)
    expect(decayLight(1, toKnee, tau)).toBeCloseTo(TAIL_KNEE, 10)
    const exponential = Math.exp(-(toKnee + 3 * tau) / tau)
    expect(decayLight(1, toKnee + 3 * tau, tau)).toBeCloseTo(TAIL_KNEE / 4, 10)
    expect(decayLight(1, toKnee + 3 * tau, tau)).toBeGreaterThan(exponential * 4)
  })

  it('leaves a trail below 5 % within 600 ms and ends in exact darkness', () => {
    for (const tau of [0.05, 0.07, 0.09, 0.12]) {
      expect(decayLight(1, 0.6, tau)).toBeLessThan(0.05)
      expect(decayLight(1, 0.15, tau)).toBeGreaterThan(0.04)
      expect(decayLight(1, 5, tau)).toBe(0)
    }
    expect(decayLight(AFTERGLOW_CUTOFF * 0.99, 0.001, 0.09)).toBe(0)
  })

  it('with no persistence (effects off) drops to darkness at once', () => {
    expect(decayLight(1, 0.008, 0)).toBe(0)
  })
})

describe('bloomMipSizes (CRT-04)', () => {
  it('halves until the picture is a few px high', () => {
    expect(bloomMipSizes({ width: 2226, height: 1228 })).toEqual([
      { width: 1113, height: 614 },
      { width: 557, height: 307 },
      { width: 279, height: 154 },
      { width: 140, height: 77 },
      { width: 70, height: 39 },
      { width: 35, height: 20 },
    ])
  })

  it('always has at least two levels, also for a tiny screen', () => {
    const sizes = bloomMipSizes({ width: 3, height: 1 })
    expect(sizes.length).toBeGreaterThanOrEqual(2)
    for (const size of sizes) {
      expect(size.width).toBeGreaterThanOrEqual(1)
      expect(size.height).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('lerpFactors', () => {
  const combine = (levels: readonly number[], factors: readonly number[]): number => {
    let result = levels.at(-1) ?? 0
    for (let i = levels.length - 2; i >= 0; i -= 1) result = (factors[i] ?? 0) * result + (1 - (factors[i] ?? 0)) * (levels[i] ?? 0)
    return result
  }

  it('turns per-level weights into the blend factors of the upsample chain', () => {
    const weights = [0.4, 0.3, 0.2, 0.1]
    const factors = lerpFactors(weights)
    expect(factors).toHaveLength(3)
    weights.forEach((weight, level) => {
      const only = weights.map((_, index) => (index === level ? 1 : 0))
      expect(combine(only, factors)).toBeCloseTo(weight, 10)
    })
  })

  it('normalises, so a flat field keeps its level', () => {
    const factors = lerpFactors([3, 2, 1, 1, 1])
    expect(combine([1, 1, 1, 1, 1], factors)).toBeCloseTo(1, 10)
    for (const factor of factors) {
      expect(factor).toBeGreaterThanOrEqual(0)
      expect(factor).toBeLessThanOrEqual(1)
    }
  })

  it('has weights for every level the largest screen needs', () => {
    expect(BLOOM_WEIGHTS.length).toBeGreaterThanOrEqual(bloomMipSizes({ width: 8000, height: 5000 }).length)
  })

  it('keeps the halo the same size in points at 1x and 2x', () => {
    expect(bloomWeights(4, 2)).toEqual(BLOOM_WEIGHTS.slice(0, 4))
    expect(bloomWeights(4, 1)).toEqual(BLOOM_WEIGHTS.slice(1, 5))
    expect(bloomWeights(9, 1).at(-1)).toBe(0)
  })
})

describe('scanlines (CRT-02)', () => {
  it('have a whole period of 4 pt in device px', () => {
    expect(scanlinePeriod(2)).toBe(8)
    expect(scanlinePeriod(1)).toBe(4)
    expect(scanlinePeriod(3)).toBe(12)
    expect(scanlinePeriod(1.5)).toBe(6)
    expect(scanlinePeriod(0.4)).toBe(2)
  })

  it('keep the mean brightness, so the raster colour does not depend on them', () => {
    for (const period of [4, 6, 8, 12]) {
      let sum = 0
      for (let px = 0; px < period; px += 1) sum += scanlineProfile((px + 0.5) / period, 1 / period, SCANLINE_DEPTH)
      expect(sum / period).toBeCloseTo(1, 10)
    }
  })

  it('are half bright and half dark with dark lines at 0.5-0.7 of the bright ones', () => {
    const rows = Array.from({ length: 8 }, (_, px) => scanlineProfile((px + 0.5) / 8, 1 / 8, SCANLINE_DEPTH))
    const bright = rows.filter((row) => row > 1)
    const dark = rows.filter((row) => row < 1)
    expect(bright).toHaveLength(4)
    expect(dark).toHaveLength(4)
    const ratio = Math.min(...dark) / Math.max(...bright)
    expect(ratio).toBeGreaterThan(0.5)
    expect(ratio).toBeLessThan(0.7)
  })

  it('fade out instead of aliasing when a line gets as small as a pixel', () => {
    expect(scanlineProfile(0.3, 1, SCANLINE_DEPTH)).toBeCloseTo(1, 10)
    expect(scanlineProfile(0.3, 0, 0)).toBe(1)
  })
})

describe('toneCurve (CRT-10)', () => {
  it('leaves everything below the knee alone', () => {
    for (const x of [0, 0.1, 0.5, 0.84]) expect(toneCurve(x, 1)).toBe(x)
  })

  it('rolls off smoothly and never reaches white in SDR', () => {
    let previous = toneCurve(0.84, 1)
    for (let x = 0.85; x < 40; x *= 1.07) {
      const y = toneCurve(x, 1)
      expect(y).toBeGreaterThan(previous - 1e-12)
      expect(y).toBeLessThanOrEqual(1)
      expect(y).toBeLessThanOrEqual(x)
      previous = y
    }
    expect(toneCurve(1.2, 1)).toBeLessThan(0.99)
    expect(toneCurve(1000, 1)).toBeCloseTo(1, 6)
    const slope = (toneCurve(0.8501, 1) - toneCurve(0.8499, 1)) / 0.0002
    expect(slope).toBeCloseTo(1, 2)
  })

  it('lets highlights go above SDR white when the display has headroom', () => {
    expect(toneCurve(1.4, 2)).toBeCloseTo(1.4, 10)
    expect(toneCurve(1.9, 2)).toBeGreaterThan(1.6)
    expect(toneCurve(50, 2)).toBeLessThanOrEqual(2)
  })
})

describe('toneMap', () => {
  it('scales all channels alike, so a clipped highlight keeps its hue', () => {
    const [r, g, b] = toneMap([3, 1.5, 0.3], 1)
    expect(r).toBeLessThanOrEqual(1)
    expect(g / r).toBeCloseTo(0.5, 10)
    expect(b / r).toBeCloseTo(0.1, 10)
  })

  it('does not touch dark colours or black', () => {
    expect(toneMap([0.2, 0.1, 0.05], 1)).toEqual([0.2, 0.1, 0.05])
    expect(toneMap([0, 0, 0], 1)).toEqual([0, 0, 0])
  })
})

describe('srgbEncode', () => {
  it('is the sRGB transfer function, continued above 1 for HDR', () => {
    expect(srgbEncode(0)).toBe(0)
    expect(srgbEncode(1)).toBeCloseTo(1, 10)
    expect(srgbEncode(0.002)).toBeCloseTo(0.02584, 5)
    expect(srgbEncode(0.2158605)).toBeCloseTo(128 / 255, 5)
    expect(srgbEncode(2)).toBeGreaterThan(1)
  })
})

describe('knobs', () => {
  it('CRT-09: brightness rises monotonically and is 1 at the default', () => {
    expect(brightnessGain(0.65)).toBeCloseTo(1, 10)
    let previous = 0
    for (let knob = 0; knob <= 1.0001; knob += 0.05) {
      expect(brightnessGain(knob)).toBeGreaterThan(previous)
      previous = brightnessGain(knob)
    }
    expect(brightnessGain(0)).toBeGreaterThan(0.3)
    expect(brightnessGain(1)).toBeLessThan(2)
  })

  it('CRT-04: glow grows with the knob and with the effect level, and is off without effects', () => {
    expect(glowGain(0.5, 0)).toBe(0)
    expect(glowGain(0, 1)).toBeGreaterThan(0)
    expect(glowGain(1, 1)).toBeGreaterThan(glowGain(0.5, 1) * 2)
    expect(glowGain(0.5, 1)).toBeGreaterThan(glowGain(0, 1) * 2)
    expect(glowGain(0.5, 0.5)).toBeCloseTo(glowGain(0.5, 1) / 2, 10)
  })

  it('FX levels: interference is the knob in full, 30 % of it in subtle, nothing in off', () => {
    expect(effectiveInterference(0.8, 1)).toBeCloseTo(0.8, 10)
    expect(effectiveInterference(0.8, 0.5)).toBeCloseTo(0.24, 10)
    expect(effectiveInterference(0.8, 0)).toBe(0)
  })

  it('CRT-06: jitter stays under 1 pt at 25 and a quarter cell (2.5 pt) at 100, and is 0 at 0', () => {
    expect(jitterPoints(0)).toBe(0)
    expect(jitterPoints(0.25)).toBeGreaterThan(0)
    expect(jitterPoints(0.25)).toBeLessThanOrEqual(1)
    expect(jitterPoints(1)).toBeLessThanOrEqual(2.5)
    expect(jitterPoints(1)).toBeGreaterThan(jitterPoints(0.25) * 4)
  })

  it('CRT-06: snow stays under 10 % of text at 25 and 35 % at 100, and is 0 at 0', () => {
    expect(noiseAmplitude(0, 0)).toBe(0)
    expect(noiseAmplitude(0.25, 0)).toBeGreaterThan(0)
    expect(noiseAmplitude(0.25, 0)).toBeLessThan(0.1)
    expect(noiseAmplitude(1, 0)).toBeLessThan(0.35)
    expect(noiseAmplitude(0, 1)).toBeGreaterThan(noiseAmplitude(1, 0))
  })
})
