import { PHOSPHOR_IDS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { PHOSPHORS } from '../phosphor'
import { resolveCellColors } from '../text/cell-colors'
import { luminance } from '../text/color-space'
import { burn, ExposureMeter, ghostGain, MAX_GHOST, STEP_SECONDS } from './burn-in'

const MINUTE = 60

describe('burn (TUBE-01)', () => {
  it('leaves a trace after 5 minutes of a still picture and is full after 20', () => {
    expect(burn(0, 1, 5 * MINUTE)).toBeGreaterThan(0.3)
    expect(burn(0, 1, 5 * MINUTE)).toBeLessThan(0.7)
    expect(burn(0, 1, 20 * MINUTE)).toBeGreaterThan(0.94)
    expect(burn(0, 1, 24 * 60 * MINUTE)).toBeLessThanOrEqual(1)
  })

  it('does not notice what stands for less than half a minute', () => {
    expect(burn(0, 1, 20)).toBeLessThan(0.06)
  })

  it('fades within about 10 minutes of other content', () => {
    expect(burn(1, 0, 4 * MINUTE)).toBeGreaterThan(0.2)
    expect(burn(1, 0, 10 * MINUTE)).toBeLessThan(0.06)
  })

  it('goes no further than the light of the picture', () => {
    expect(burn(0, 0.4, 120 * MINUTE)).toBeCloseTo(0.4, 5)
    expect(burn(0.4, 0.4, MINUTE)).toBeCloseTo(0.4, 10)
  })

  it('is the same in one long step and in many short ones', () => {
    for (const [from, light] of [[0, 1], [1, 0.2], [0.3, 0.7]] as const) {
      let value: number = from
      for (let second = 0; second < 900; second++) value = burn(value, light, 1)
      expect(value).toBeCloseTo(burn(from, light, 900), 9)
    }
  })
})

describe('ExposureMeter (TUBE-02)', () => {
  const run = (meter: ExposureMeter<string>, from: number, to: number, picture: string, fps = 60): { picture: string | null; seconds: number }[] => {
    const steps: { picture: string | null; seconds: number }[] = []
    for (let frame = 0; frame <= (to - from) * fps; frame++) steps.push(...meter.frame(from + frame / fps, picture, true))
    return steps
  }
  const total = (steps: readonly { seconds: number }[]): number => steps.reduce((sum, { seconds }) => sum + seconds, 0)

  it('asks for a step about once a second, whatever the frame rate, and loses no time', () => {
    for (const fps of [30, 60, 120]) {
      const steps = run(new ExposureMeter<string>(true), 0, 60, 'a', fps)
      expect(steps.length).toBeGreaterThan(45)
      expect(steps.length).toBeLessThanOrEqual(60)
      expect(total(steps)).toBeGreaterThan(60 - STEP_SECONDS - 0.1)
      expect(total(steps)).toBeLessThanOrEqual(60)
    }
  })

  it('credits time without frames to the picture that stood there, not to the one that ends it', () => {
    const meter = new ExposureMeter<string>(true)
    meter.frame(0, 'old', true)
    expect(meter.frame(600, 'new', true)).toEqual([{ picture: 'old', seconds: 600 }])
  })

  it('counts time with burn-in turned off as time without a picture, so an old ghost fades', () => {
    const meter = new ExposureMeter<string>(true)
    meter.frame(0, 'a', true)
    expect(meter.frame(10, 'a', false)).toEqual([{ picture: 'a', seconds: 10 }])
    expect(meter.frame(300, 'a', false)).toEqual([])
    expect(meter.frame(310, 'b', true)).toEqual([{ picture: null, seconds: 300 }])
  })

  it('ages the picture that is there now by any time at the next frame', () => {
    const meter = new ExposureMeter<string>(true)
    meter.frame(0, 'a', true)
    meter.age(1200)
    expect(meter.frame(0.01, 'b', true)).toEqual([{ picture: 'a', seconds: 1200.01 }])
  })

  it('a still renderer ages only when told to, so two pictures of the same screen are equal', () => {
    const meter = new ExposureMeter<string>(false)
    expect(run(meter, 0, 20, 'a')).toEqual([])
    meter.age(60)
    expect(meter.frame(50, 'b', true)).toEqual([{ picture: 'a', seconds: 60 }])
    expect(meter.frame(90, 'b', true)).toEqual([])
  })

  it('forgets a picture whose texture is gone, and ignores a clock that runs backwards', () => {
    const meter = new ExposureMeter<string>(true)
    meter.frame(0, 'a', true)
    meter.forgetPicture()
    expect(meter.frame(100, 'b', true)).toEqual([])
    expect(meter.frame(50, 'b', true)).toEqual([])
    expect(meter.frame(52, 'b', true)).toEqual([{ picture: 'b', seconds: 2 }])
  })

  it('hands out the time in front of a picture that is about to go, once, or a resize after 20 still minutes would lose them', () => {
    const meter = new ExposureMeter<string>(true)
    expect(meter.settle(0)).toEqual([])
    meter.frame(0, 'a', true)
    meter.age(60)
    expect(meter.settle(1200)).toEqual([{ picture: 'a', seconds: 1260 }])
    meter.forgetPicture()
    expect(meter.frame(1200, 'b', true)).toEqual([])
    expect(meter.frame(1202, 'b', true)).toEqual([{ picture: 'b', seconds: 2 }])
  })

  it('settling between two frames loses nothing that is too short for a step', () => {
    const meter = new ExposureMeter<string>(true)
    meter.frame(0, 'a', true)
    expect(meter.settle(0.6)).toEqual([])
    const [step] = meter.frame(1.2, 'b', true)
    expect(step?.picture).toBe('a')
    expect(step?.seconds).toBeCloseTo(1.2, 9)
  })

  it('after a degaussing the time before it no longer counts', () => {
    const meter = new ExposureMeter<string>(true)
    meter.frame(0, 'a', true)
    meter.age(1200)
    meter.reset()
    expect(meter.frame(0.1, 'a', true)).toEqual([])
  })
})

describe.each(PHOSPHOR_IDS)('ghostGain in %s (TUBE-01)', (id) => {
  const phosphor = PHOSPHORS[id]
  const raster = luminance(phosphor.rasterCentre)
  const ghost = raster * ghostGain(id, 1, 1)

  it('is at most 6 % of text light and strong enough to be seen on the raster', () => {
    expect(ghost).toBeLessThanOrEqual(MAX_GHOST * luminance(phosphor.text))
    expect(ghost).toBeGreaterThan(raster * 0.4)
    expect(raster * ghostGain(id, 0.35, 1), 'at the default').toBeGreaterThan(raster * 0.2)
  })

  it('COLOR-04 still holds for text on a full ghost', () => {
    ANSI_PALETTE.forEach((fg, index) => {
      for (const dim of [false, true]) {
        const text = luminance(resolveCellColors({ fg, bg: null, bold: false, dim, swapped: false, solid: false }, phosphor).glyph)
        const needed = dim || index % 8 === 0 ? 3 : 4.5
        expect((text + raster + ghost + 0.05) / (raster + ghost + 0.05), `ANSI ${index}${dim ? ' dim' : ''}`).toBeGreaterThanOrEqual(needed)
      }
    })
  })

  it('COLOR-07 COLOR-04 holds there, too, for ANSI colours that a program has made as dark as can be', () => {
    for (const [floor, needed] of [['readable', 4.5], ['visible', 3]] as const) {
      const text = luminance(resolveCellColors({ fg: 0, bg: null, bold: false, dim: false, swapped: false, solid: false, floor }, phosphor).glyph)
      expect((text + raster + ghost + 0.05) / (raster + ghost + 0.05), floor).toBeGreaterThanOrEqual(needed)
    }
  })

  it('is off at 0 and without effects, and weaker in between', () => {
    expect(ghostGain(id, 0, 1)).toBe(0)
    expect(ghostGain(id, 1, 0)).toBe(0)
    expect(ghostGain(id, 0.35, 1)).toBeLessThan(ghostGain(id, 1, 1))
    expect(ghostGain(id, 1, 0.5)).toBeCloseTo(ghostGain(id, 1, 1) / 2, 10)
  })
})
