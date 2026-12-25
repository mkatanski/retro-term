import { BUTTON_COUNT } from '@shared/buttons'
import { MAX_CHANNELS } from '@shared/commands'
import { PHOSPHOR_IDS } from '@shared/settings'
import type { ControlId, RenderInput } from '../../contracts/render'
import { brightnessGain } from '../../gpu/crt/crt-math'
import { PHOSPHORS, type LinearRgb } from '../../gpu/phosphor'
import { SWITCH_LAMPS } from './chassis-uniforms'
import { GLIMMER, knobPointer, phosphorColour, switchPointer } from './parts'

export const DYNAMICS_FLOATS = 80
export const DYNAMICS_BYTES = DYNAMICS_FLOATS * 4

export type DynamicsInput = Pick<RenderInput, 'settings' | 'leds' | 'channels' | 'controls' | 'keys' | 'signal'>

const KNOB_IDS: readonly ControlId[] = ['knob-brightness', 'knob-glow', 'knob-interference']
const KEY_IDS: readonly ControlId[] = ['key-1', 'key-2', 'key-3', 'key-4', 'key-5']

const unit = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

/** Twin of the flash term in composite.wgsl. */
const FLASH_GAIN = 0.45

/** What the glass radiates apart from the text: rgb of the bare raster, and in the last place the gain of the text's light. */
function tubeLight({ settings, signal }: DynamicsInput, raster: LinearRgb): number[] {
  const gain = brightnessGain(settings.brightness) * unit(signal.power) * (1 - unit(signal.collapse)) * signal.flicker
  const { text } = PHOSPHORS[settings.phosphor]
  return [...raster.map((channel, index) => (channel + (text[index] ?? 0) * FLASH_GAIN * signal.flash) * gain), gain]
}

/** Writes the `Dynamics` struct of chassis.wgsl: the state of everything on the chassis that moves or lights up. */
export function packDynamics(target: Float32Array, input: DynamicsInput): void {
  if (target.length !== DYNAMICS_FLOATS) throw new Error(`The dynamics uniform needs ${DYNAMICS_FLOATS} floats, got ${target.length}`)
  const { settings, leds, channels, controls, keys } = input
  const highlight = (id: ControlId | undefined): number => (id !== undefined && controls.highlighted === id ? 1 : 0)
  const knobs = [settings.brightness, settings.glow, settings.interference]
  const chosen = PHOSPHOR_IDS.indexOf(settings.phosphor)
  // The lamps of the channels come dimmed already.
  const power = unit(leds.power)
  const lampRow = (light: (index: number) => number): number[] => Array.from({ length: SWITCH_LAMPS }, (_, index) => unit(light(index)))

  target.set([
    ...knobs.flatMap((value, index) => [...knobPointer(value), highlight(KNOB_IDS[index]), 0]),
    ...Array.from({ length: BUTTON_COUNT }, (_, index) => [
      unit((keys[index]?.light ?? 0) * power), controls.pressedKey === index ? 1 : 0, highlight(KEY_IDS[index]), 0,
    ]).flat(),
    unit(leds.power), unit(leds.activity), unit(leds.fault), unit(leds.call),
    ...switchPointer(channels.active - 1, MAX_CHANNELS), highlight('knob-channel'), 0,
    ...switchPointer(chosen, PHOSPHOR_IDS.length), highlight('knob-phosphor'), 0,
    ...lampRow((index) => channels.lamps[index] ?? 0),
    ...lampRow((index) => (index < PHOSPHOR_IDS.length ? power * (index === chosen ? 1 : GLIMMER) : 0)),
    ...phosphorColour(settings.phosphor), 1,
    settings.sound ? 1 : 0, 0, highlight('speaker'), 0,
    0, controls.plateIn ? 1 : 0, highlight('plate'), 0,
    ...tubeLight(input, PHOSPHORS[settings.phosphor].rasterCentre),
    ...tubeLight(input, PHOSPHORS[settings.phosphor].rasterEdge),
  ])
}
