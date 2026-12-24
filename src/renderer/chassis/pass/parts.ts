import type { PhosphorId } from '@shared/settings'
import { PHOSPHORS, type LinearRgb } from '../../gpu/phosphor'
import type { ChassisLayout } from '../layout'

/** Sizes of the small parts, in reference px (multiply by `layout.scale` for CSS px). */
export const VENT_PITCH = 11.2
export const VENT_SLOT_WIDTH = 6
export const SPEAKER_SLOTS = 4
export const SPEAKER_PITCH = 9
export const SPEAKER_SLOT_HEIGHT = 6

export const KNOB_SWEEP_DEGREES = 270

const unit = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

/** Pointer angle in radians for a knob value 0..1: 0 is straight up, positive is clockwise. */
export function knobAngle(value: number): number {
  return ((unit(value) - 0.5) * KNOB_SWEEP_DEGREES * Math.PI) / 180
}

/** Unit vector along the pointer line, y down as on screen. */
export function knobPointer(value: number): readonly [number, number] {
  const angle = knobAngle(value)
  return [Math.sin(angle), -Math.cos(angle)]
}

export interface SlotRow {
  readonly count: number
  /** Distance between slot centres, CSS px. */
  readonly pitch: number
}

/** As many whole vertical slots as the vent area holds. */
export function ventSlots(layout: ChassisLayout): SlotRow {
  const pitch = VENT_PITCH * layout.scale
  const slot = VENT_SLOT_WIDTH * layout.scale
  return { count: Math.max(1, Math.floor((layout.vents.width - slot) / pitch + 1e-6) + 1), pitch }
}

export interface SpeakerSlotRow extends SlotRow {
  readonly slotHeight: number
}

export function speakerSlots(layout: ChassisLayout): SpeakerSlotRow {
  return { count: SPEAKER_SLOTS, pitch: SPEAKER_PITCH * layout.scale, slotHeight: SPEAKER_SLOT_HEIGHT * layout.scale }
}

/** Slot direction of each screw head in radians, in the order of `layout.screws`. Fixed, so every bake looks the same. */
export function screwSlotAngles(): readonly [number, number, number, number] {
  return [2.36, 0.26, 1.2, 0.72]
}

/** Light of a lit phosphor key, linear RGB. The monochrome tubes use their deep hue: amber is the reference's orange. */
export function keyColour(id: PhosphorId): LinearRgb {
  const phosphor = PHOSPHORS[id]
  return phosphor.monochrome ? phosphor.dim : phosphor.text
}

/** Lamp colours at full brightness, linear RGB, in the order power, activity, fault. */
export const LED_COLOURS: readonly [LinearRgb, LinearRgb, LinearRgb] = [
  [1.0, 0.82, 0.62],
  [0.62, 0.84, 0.74],
  [1.0, 0.12, 0.04],
]
