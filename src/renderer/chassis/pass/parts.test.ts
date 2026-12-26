import { CHASSIS_SIZES, PHOSPHOR_IDS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { PHOSPHORS } from '../../gpu/phosphor'
import { computeLayout, switchAngle } from '../layout'
import {
  CHANNEL_LAMP_COLOUR,
  KNOB_SWEEP_DEGREES,
  SPEAKER_SLOTS,
  VENT_PITCH,
  VENT_SLOT_WIDTH,
  knobAngle,
  knobPointer,
  phosphorColour,
  screwSlotAngles,
  speakerSlots,
  switchPointer,
  ventSlots,
} from './parts'

const SIZES = [
  { width: 720, height: 480 },
  { width: 720, height: 520 },
  { width: 1283, height: 861 },
  { width: 1900, height: 900 },
  { width: 3840, height: 2160 },
] as const

describe('knobAngle', () => {
  it('CTRL-01 sweeps 270 degrees, from -135 at 0 to +135 at 1, measured clockwise from straight up', () => {
    expect(KNOB_SWEEP_DEGREES).toBe(270)
    expect(knobAngle(0)).toBeCloseTo((-135 * Math.PI) / 180, 6)
    expect(knobAngle(0.5)).toBeCloseTo(0, 6)
    expect(knobAngle(1)).toBeCloseTo((135 * Math.PI) / 180, 6)
  })

  it('CTRL-01 clamps values outside 0..1 and treats NaN as 0', () => {
    expect(knobAngle(-3)).toBe(knobAngle(0))
    expect(knobAngle(7)).toBe(knobAngle(1))
    expect(knobAngle(Number.NaN)).toBe(knobAngle(0))
  })
})

describe('knobPointer', () => {
  it('CTRL-01 points straight up in the middle, in screen coordinates with y down', () => {
    const [x, y] = knobPointer(0.5)
    expect(x).toBeCloseTo(0, 6)
    expect(y).toBeCloseTo(-1, 6)
  })

  it('CTRL-01 points down-left at 0 and down-right at 1', () => {
    const low = knobPointer(0)
    const high = knobPointer(1)
    expect(low[0]).toBeCloseTo(-Math.SQRT1_2, 6)
    expect(low[1]).toBeCloseTo(Math.SQRT1_2, 6)
    expect(high[0]).toBeCloseTo(Math.SQRT1_2, 6)
    expect(high[1]).toBeCloseTo(Math.SQRT1_2, 6)
  })
})

describe('switchPointer', () => {
  it('CHAN-08 CTRL-08 points from the middle of a switch at the lamp of its position', () => {
    const { channelSwitch, phosphorSwitch } = computeLayout({ width: 1283, height: 861 })
    for (const { knob, lamps } of [channelSwitch, phosphorSwitch]) {
      lamps.forEach((lamp, index) => {
        const [x, y] = switchPointer(index, lamps.length)
        const distance = Math.hypot(lamp.cx - knob.cx, lamp.cy - knob.cy)
        expect(x).toBeCloseTo((lamp.cx - knob.cx) / distance, 6)
        expect(y).toBeCloseTo((lamp.cy - knob.cy) / distance, 6)
        expect(x).toBeCloseTo(Math.sin(switchAngle(index, lamps.length)), 6)
      })
    }
  })

  it('CHAN-08 stays at a real position whatever number it is given', () => {
    expect(switchPointer(-1, 8)).toEqual(switchPointer(0, 8))
    expect(switchPointer(99, 8)).toEqual(switchPointer(7, 8))
    expect(switchPointer(Number.NaN, 8)).toEqual(switchPointer(0, 8))
  })
})

describe('CHANNEL_LAMP_COLOUR', () => {
  it('CHAN-08 CALL-03 is as warm as the call lamp, so that the two read as one signal', () => {
    const [r, g, b] = CHANNEL_LAMP_COLOUR
    expect(r).toBeGreaterThan(g)
    expect(g).toBeGreaterThan(b * 2)
  })
})

describe('ventSlots', () => {
  it('CHASSIS-05 has 40 slots at the reference size, as in the reference picture', () => {
    expect(ventSlots(computeLayout({ width: 1283, height: 861 })).count).toBe(40)
  })

  it.each(SIZES)('CHASSIS-05 keeps whole slots inside the vent area at $width x $height', (size) => {
    const layout = computeLayout(size)
    const { count, pitch } = ventSlots(layout)
    expect(Number.isInteger(count)).toBe(true)
    expect(count).toBeGreaterThanOrEqual(12)
    expect(pitch).toBeCloseTo(VENT_PITCH * layout.scale, 6)
    expect((count - 1) * pitch + VENT_SLOT_WIDTH * layout.scale).toBeLessThanOrEqual(layout.vents.width + 1e-6)
    expect(count * pitch + VENT_SLOT_WIDTH * layout.scale).toBeGreaterThan(layout.vents.width)
  })
})

describe('speakerSlots', () => {
  it.each(CHASSIS_SIZES)('CHASSIS-05 CHASSIS-09 has four horizontal slots that fit the grille of a chassis of size %f', (size) => {
    const layout = computeLayout({ width: 1900, height: 1200 }, { mode: 'housing', size })
    const { count, pitch, slotHeight } = speakerSlots(layout)
    expect(count).toBe(SPEAKER_SLOTS)
    expect(count).toBe(4)
    expect((count - 1) * pitch + slotHeight).toBeLessThanOrEqual(layout.speaker.height)
  })
})

describe('screwSlotAngles', () => {
  it('CHASSIS-05 gives the four screws clearly different slot angles', () => {
    const angles = screwSlotAngles()
    expect(angles).toHaveLength(4)
    for (const [index, angle] of angles.entries()) {
      expect(angle).toBeGreaterThanOrEqual(0)
      expect(angle).toBeLessThan(Math.PI)
      for (const other of angles.slice(index + 1)) {
        const apart = Math.abs(angle - other)
        expect(Math.min(apart, Math.PI - apart)).toBeGreaterThan(0.2)
      }
    }
  })

  it('CHASSIS-02 is the same on every call', () => {
    expect(screwSlotAngles()).toEqual(screwSlotAngles())
  })
})

describe('phosphorColour', () => {
  it('CTRL-08 lights the lamp of amber orange, as the key in the reference', () => {
    const [r, g, b] = phosphorColour('amber')
    expect(r).toBeGreaterThan(g * 2)
    expect(g).toBeGreaterThan(b * 2)
  })

  it('CTRL-08 gives every lamp the hue of its phosphor', () => {
    for (const id of PHOSPHOR_IDS) {
      const colour = phosphorColour(id)
      const text = PHOSPHORS[id].text
      const strongest = (rgb: readonly number[]): number => rgb.indexOf(Math.max(...rgb))
      expect(strongest(colour)).toBe(strongest(text))
      expect(Math.max(...colour)).toBeLessThanOrEqual(1)
    }
  })
})
