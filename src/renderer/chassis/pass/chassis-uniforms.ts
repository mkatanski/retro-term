import { PHOSPHOR_IDS } from '@shared/settings'
import type { ChassisLayout, Circle, Rect } from '../layout'
import type { LabelCell } from './labels'
import { LABEL_COUNT } from './labels'
import { CHANNEL_LAMP_COLOUR, LED_COLOURS, SPEAKER_PITCH, SPEAKER_SLOTS, keyColour, screwSlotAngles, ventSlots } from './parts'

export const CHASSIS_FLOATS = 256
export const CHASSIS_BYTES = CHASSIS_FLOATS * 4

/** Writes the `Chassis` struct of chassis.wgsl. */
export function packChassis(target: Float32Array, layout: ChassisLayout, dpr: number, labels: readonly LabelCell[]): void {
  if (target.length !== CHASSIS_FLOATS) throw new Error(`The chassis uniform needs ${CHASSIS_FLOATS} floats, got ${target.length}`)
  if (labels.length !== LABEL_COUNT) throw new Error(`The chassis uniform needs ${LABEL_COUNT} labels, got ${labels.length}`)

  const rect = (r: Rect): number[] => [r.x * dpr, r.y * dpr, r.width * dpr, r.height * dpr]
  const circle = (c: Circle, extra = 0): number[] => [c.cx * dpr, c.cy * dpr, c.radius * dpr, extra]
  const angles = screwSlotAngles()
  const vents = ventSlots(layout)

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
    ...layout.buttons.flatMap(rect),
    ...layout.screws.flatMap((screw, index) => circle(screw, angles[index])),
    ...labels.flatMap((cell) => [cell.x, cell.y, cell.width, cell.height]),
    ...labels.flatMap((cell) => [cell.atlasX, cell.atlasY, cell.style === 'plate' ? 0 : 1, 0]),
    ...PHOSPHOR_IDS.flatMap((id) => [...keyColour(id), 1]),
    ...LED_COLOURS.flatMap((colour) => [...colour, 1]),
    ...circle(layout.channelKnob),
    ...layout.channelLamps.flatMap((lamp) => circle(lamp)),
    ...CHANNEL_LAMP_COLOUR, 1,
  ])
}
