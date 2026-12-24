import { DEFAULT_SETTINGS, EFFECT_LEVELS, PHOSPHOR_IDS, type Settings } from '@shared/settings'
import { computeLayout, type ChassisLayout } from '../../../chassis/layout'
import { createCellGrid } from '../../../contracts/cell-grid'
import type { PassContext, RenderInput } from '../../../contracts/render'
import type { SignalState } from '../../../contracts/signal'
import type { LabContext } from '../../../lab/lab-scene'
import { FRAME_BYTES, FRAME_FLOATS, packFrame } from '../../frame-uniforms'
import { lightTextureSize } from '../../light-texture'
import { createBloomPass } from '../bloom-pass'
import { createCompositePass } from '../composite-pass'
import type { FrameProfiler } from '../pass-profiler'
import { createPhosphorPass } from '../phosphor-pass'
import { createStandIns } from './stand-ins'

export interface CrtRig {
  readonly layout: ChassisLayout
  settings: Settings
  signal: SignalState
  setText(lines: readonly string[]): void
  /** Renders one frame to the canvas, `dt` seconds after the previous one. */
  frame(dt: number): void
  dispose(): void
}

const number = (params: URLSearchParams, name: string, fallback: number, low: number, high: number): number => {
  const raw = params.get(name)
  const value = raw === null || raw === '' ? Number.NaN : Number(raw)
  return Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback
}

const oneOf = <T extends string>(options: readonly T[], value: string | null, fallback: T): T =>
  options.find((option) => option === value) ?? fallback

/** Knob values are given as on the chassis, 0..100. */
export function settingsFromParams(params: URLSearchParams): Settings {
  const knob = (name: string, fallback: number): number => number(params, name, fallback * 100, 0, 100) / 100
  const effects = params.get('effects')
  return {
    ...DEFAULT_SETTINGS,
    phosphor: oneOf(PHOSPHOR_IDS, params.get('phosphor'), DEFAULT_SETTINGS.phosphor),
    // `effects` takes a level name or the amount the shaders see: 0, 0.5, 1.
    effects: effects === '0' ? 'off' : effects === '0.5' ? 'subtle' : effects === '1' ? 'full' : oneOf(EFFECT_LEVELS, effects, DEFAULT_SETTINGS.effects),
    brightness: knob('brightness', DEFAULT_SETTINGS.brightness),
    glow: knob('glow', DEFAULT_SETTINGS.glow),
    interference: knob('interference', DEFAULT_SETTINGS.interference),
  }
}

export function signalFromParams(params: URLSearchParams): SignalState {
  return {
    power: number(params, 'power', 1, 0, 1),
    collapse: number(params, 'collapse', 0, 0, 1),
    glitch: number(params, 'glitch', 0, 0, 1),
    roll: number(params, 'roll', 0, 0, 1),
    noise: number(params, 'noise', 0, 0, 1),
    flash: number(params, 'flash', 0, 0, 1),
    flicker: number(params, 'flicker', 1, 0, 2),
  }
}

/** The three CRT passes behind stand-in text and chassis, driven frame by frame on a clock the scene owns. */
export async function createCrtRig(lab: LabContext, profiler?: FrameProfiler): Promise<CrtRig> {
  const { device, context: canvasContext, format } = lab.gpu
  const { dpr, params } = lab
  const layout = computeLayout({ width: lab.width, height: lab.height })
  const frameBuffer = device.createBuffer({ label: 'frame', size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const frameData = new Float32Array(FRAME_FLOATS)

  const standIns = await createStandIns({
    device,
    frame: frameBuffer,
    layout,
    dpr,
    lightSize: lightTextureSize(layout.screen, dpr),
    fontPixel: Math.round(number(params, 'font', 3 * dpr, 1, 16)),
  })
  const phosphor = createPhosphorPass(device, profiler)
  const bloom = createBloomPass(device, profiler)
  const composite = createCompositePass(device, format, profiler)
  for (const pass of [phosphor, bloom, composite]) pass.resize(layout, dpr)
  composite.setHeadroom(number(params, 'hdr', 1, 1, 16))

  const grid = createCellGrid(1, 1)
  let time = number(params, 'time', 1, 0, 1e6)
  let frameIndex = 0

  const rig: CrtRig = {
    layout,
    settings: settingsFromParams(params),
    signal: signalFromParams(params),
    setText: (lines) => { standIns.setText(lines) },
    frame(dt) {
      time += dt
      frameIndex += 1
      const input: RenderInput = {
        time,
        grid,
        cursor: { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 },
        settings: rig.settings,
        signal: rig.signal,
        leds: { power: 1, activity: 0, fault: 0 },
        controls: { pressedButton: -1, highlighted: null },
        reducedMotion: params.get('motion') === 'reduced',
      }
      packFrame(frameData, layout, dpr, input, { dt, frameIndex })
      device.queue.writeBuffer(frameBuffer, 0, frameData)

      const encoder = device.createCommandEncoder({ label: 'crt lab frame' })
      const pass: PassContext = { device, encoder, frame: frameBuffer, input, dt }
      const drawn = standIns.encode(encoder)
      const light = phosphor.encode(pass, drawn.text)
      const halo = bloom.encode(pass, light)
      composite.encode(pass, { phosphor: light, bloom: halo, chassis: drawn.chassis }, canvasContext.getCurrentTexture().createView())
      profiler?.resolve(encoder)
      device.queue.submit([encoder.finish()])
    },
    dispose() {
      for (const pass of [phosphor, bloom, composite]) pass.dispose()
      standIns.dispose()
      frameBuffer.destroy()
    },
  }
  return rig
}
