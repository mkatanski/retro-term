import { PHOSPHOR_IDS, type EffectLevel } from '@shared/settings'
import type { ChassisLayout } from '../chassis/layout'
import { CONTROL_IDS, type RenderInput } from '../contracts/render'
import { CURVATURE_FULL, CURVATURE_SUBTLE, SAG_FULL } from './crt-geometry'
import { PHOSPHORS, type LinearRgb } from './phosphor'

export const FRAME_FLOATS = 72
export const FRAME_BYTES = FRAME_FLOATS * 4

const EFFECT_AMOUNT: Readonly<Record<EffectLevel, number>> = { off: 0, subtle: 0.5, full: 1 }
const CURVATURE: Readonly<Record<EffectLevel, number>> = { off: 0, subtle: CURVATURE_SUBTLE, full: CURVATURE_FULL }

export const curvatureFor = (level: EffectLevel): number => CURVATURE[level]
export const sagFor = (level: EffectLevel, load: number): number => SAG_FULL * EFFECT_AMOUNT[level] * load

export interface FrameTiming {
  readonly dt: number
  readonly frameIndex: number
}

/** Writes the `Frame` struct of gpu/frame.wgsl. */
export function packFrame(target: Float32Array, layout: ChassisLayout, dpr: number, input: RenderInput, timing: FrameTiming): void {
  const { settings, signal, leds, controls, place } = input
  const phosphor = PHOSPHORS[settings.phosphor]
  const { screen, window } = layout
  const rgb = (color: LinearRgb): readonly number[] => [...color, 1]

  target.set([
    window.width * dpr, window.height * dpr, dpr, layout.scale,
    screen.x * dpr, screen.y * dpr, screen.width * dpr, screen.height * dpr,
    screen.radius * dpr, input.time, timing.dt, timing.frameIndex,
    settings.brightness, settings.glow, settings.interference, EFFECT_AMOUNT[settings.effects],
    CURVATURE[settings.effects], phosphor.monochrome ? 1 : 0, signal.power, signal.collapse,
    signal.glitch, signal.roll, signal.noise, signal.flash,
    signal.flicker, PHOSPHOR_IDS.indexOf(settings.phosphor), controls.pressedButton, settings.sound ? 1 : 0,
    leds.power, leds.activity, leds.fault, leds.call,
    settings.brightness, settings.glow, settings.interference, 0,
    controls.highlighted === null ? -1 : CONTROL_IDS.indexOf(controls.highlighted), signal.degauss, signal.degaussAge, signal.load,
    settings.glass, place.x, place.y, settings.burnIn,
    sagFor(settings.effects, signal.load), 0, 0, 0,
    ...rgb(phosphor.text),
    ...rgb(phosphor.hot),
    ...rgb(phosphor.dim),
    ...rgb(phosphor.rasterCentre),
    ...rgb(phosphor.rasterEdge),
    ...phosphor.decay, 0,
  ])
}
