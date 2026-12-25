import { PHOSPHOR_IDS } from '@shared/settings'
import type { LinearRgb } from '../../gpu/phosphor'
import type { ChassisLayout, Circle, Rect } from '../layout'
import type { LabelCell } from './labels'
import { LABEL_COUNT } from './labels'
import { CHANNEL_LAMP_COLOUR, LED_COLOURS, SPEAKER_PITCH, SPEAKER_SLOTS, phosphorColour, screwSlotAngles, ventSlots } from './parts'

/** Lamps the shader has room for at each of the two switches. */
export const SWITCH_LAMPS = 8

export const CHASSIS_FLOATS = 340
export const CHASSIS_BYTES = CHASSIS_FLOATS * 4

/** Writes the `Chassis` struct of chassis.wgsl. */
export function packChassis(target: Float32Array, layout: ChassisLayout, dpr: number, labels: readonly LabelCell[]): void {
  if (target.length !== CHASSIS_FLOATS) throw new Error(`The chassis uniform needs ${CHASSIS_FLOATS} floats, got ${target.length}`)
  if (labels.length !== LABEL_COUNT) throw new Error(`The chassis uniform needs ${LABEL_COUNT} labels, got ${labels.length}`)

  const rect = (r: Rect): number[] => [r.x * dpr, r.y * dpr, r.width * dpr, r.height * dpr]
  const circle = (c: Circle, extra = 0): number[] => [c.cx * dpr, c.cy * dpr, c.radius * dpr, extra]
  const angles = screwSlotAngles()
  const vents = ventSlots(layout)
  const switches = [layout.channelSwitch, layout.phosphorSwitch]
  /** A lamp that the switch does not have is a circle of no size. */
  const perLamp = (write: (index: number) => number[] | undefined): number[] =>
    Array.from({ length: SWITCH_LAMPS }, (_, index) => write(index) ?? [0, 0, 0, 0]).flat()
  const lit = (colour: LinearRgb): number[] => [...colour, 1]

  target.set([
    layout.window.width * dpr, layout.window.height * dpr, dpr, layout.scale * dpr,
    ...rect(layout.body),
    ...rect(layout.recess),
    ...rect(layout.screen),
    layout.body.radius * dpr, layout.recess.radius * dpr, layout.screen.radius * dpr, 0,
    ...rect(layout.plate),
    ...rect(layout.vents),
    ...rect(layout.speaker),
    vents.count, vents.pitch * dpr, SPEAKER_SLOTS, SPEAKER_PITCH * layout.scale * dpr,
    ...layout.knobs.flatMap((knob) => circle(knob)),
    ...layout.leds.flatMap((led) => circle(led)),
    ...layout.keys.flatMap(rect),
    ...layout.screws.flatMap((screw, index) => circle(screw, angles[index])),
    ...labels.flatMap((cell) => [cell.x, cell.y, cell.width, cell.height]),
    ...labels.flatMap((cell) => [cell.atlasX, cell.atlasY, cell.style === 'plate' ? 0 : 1, 0]),
    ...LED_COLOURS.flatMap(lit),
    ...switches.flatMap(({ knob }) => circle(knob)),
    ...switches.flatMap(({ lamps }) => perLamp((index) => lamps[index] && circle(lamps[index]))),
    ...perLamp(() => lit(CHANNEL_LAMP_COLOUR)),
    ...perLamp((index) => PHOSPHOR_IDS[index] && lit(phosphorColour(PHOSPHOR_IDS[index]))),
  ])
}
