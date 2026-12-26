import { MAX_CHANNELS } from '@shared/commands'
import { legendOf, nameOf } from '@shared/button-legend'
import { DEFAULT_SETTINGS, PHOSPHOR_IDS, type PhosphorId, type Settings } from '@shared/settings'
import { computeLayout, type ChassisLayout } from '../../chassis/layout'
import { createChassisFactory, createDrawerPass, type ChassisPassOptions } from '../../chassis/pass'
import type { ButtonFace } from '../../contracts/buttons'
import { createCellGrid } from '../../contracts/cell-grid'
import { CONTROL_IDS, PLAIN_SCENE, type ChassisPass, type ControlId, type PassContext, type RenderInput } from '../../contracts/render'
import { STEADY_SIGNAL, type ChannelState } from '../../contracts/signal'
import { FRAME_BYTES, FRAME_FLOATS, packFrame } from '../../gpu/frame-uniforms'
import frameWgsl from '../../gpu/frame.wgsl?raw'
import { LIGHT_FORMAT } from '../../gpu/gpu-device'
import type { LabContext } from '../lab-scene'
import { drawerFromParams, formFromParams } from '../form'

const GLOW_SIZE = { width: 192, height: 108 } as const

const STAGE_WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var chassis: texture_2d<f32>;

const LAB_BACKGROUND = vec3f(0.0037, 0.0027, 0.0018);

@vertex
fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

// Stand-in for the picture: the bare raster of the chosen phosphor, brightest in the middle.
fn stand_in(uv: vec2f) -> vec3f {
  let c = uv * 2.0 - 1.0;
  let middle = clamp(1.0 - dot(c, c) * 0.5, 0.0, 1.0);
  return mix(frame.raster_edge.rgb, frame.raster_centre.rgb, middle * middle) * frame.power;
}

@fragment
fn fs_glow() -> @location(0) vec4f {
  return vec4f(frame.text_color.rgb * 0.10, 1.0);
}

fn to_srgb(linear: vec3f) -> vec3f {
  let c = clamp(linear, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

@fragment
fn fs_stage(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = position.xy;
  let body = textureLoad(chassis, vec2i(p), 0);
  let half = frame.screen.zw * 0.5;
  let q = abs(p - frame.screen.xy - half) - half + frame.screen_radius;
  let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - frame.screen_radius;
  let lines = 0.8 + 0.2 * step(0.5, fract(p.y / (8.0 * frame.scale * frame.dpr)));
  let picture = stand_in((p - frame.screen.xy) / frame.screen.zw) * lines;
  let behind = mix(LAB_BACKGROUND, picture, clamp(0.5 - d, 0.0, 1.0));
  if (frame.pad0 > 0.5) {
    return vec4f(vec3f(body.a), 1.0);
  }
  return vec4f(to_srgb(body.rgb + behind * (1.0 - body.a)), 1.0);
}
`

const oneOf = <T extends string>(options: readonly T[], value: string | null, fallback: T): T =>
  options.find((option) => option === value) ?? fallback

const unit = (value: string | null, fallback: number): number => {
  const parsed = value === null || value === '' ? Number.NaN : Number(value)
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : fallback
}

const flag = (value: string | null): boolean => value === '1' || value === 'true' || value === 'on'

const numbers = (value: string | null): number[] => (value ?? '').split(',').filter((item) => item !== '').map(Number)

/** The channel switch from ?channel=2&open=1,2,5&calling=5&blink=0..1 (the light of a calling lamp). */
function channelsFromParams(params: URLSearchParams): ChannelState {
  const active = numbers(params.get('channel'))[0] ?? 1
  const open = numbers(params.get('open'))
  const calling = numbers(params.get('calling'))
  const blink = unit(params.get('blink'), 1)
  const light = (channel: number): number => {
    if (calling.includes(channel)) return blink
    if (channel === active) return 1
    return open.includes(channel) ? 0.3 : 0
  }
  return { active, lamps: Array.from({ length: MAX_CHANNELS }, (_, index) => light(index + 1)) }
}

/** The programmable keys from ?keys=NEW,FIND,...&lit=0,2 (numbers of the lit ones); without `keys` those of the settings. */
function facesFromParams(params: URLSearchParams): readonly ButtonFace[] {
  const lit = numbers(params.get('lit'))
  const words = params.get('keys')?.split(',') ?? DEFAULT_SETTINGS.buttons.map(legendOf)
  return words.map((legend, index) => ({ name: nameOf(DEFAULT_SETTINGS.buttons[index] ?? null), legend, light: lit.includes(index) ? 1 : 0, on: null }))
}

/** Builds a frame's input from the scene options, e.g. ?phosphor=green&knobs=0.6,0.4,0.2&pressed=1&sound=1&fault=1. */
export function inputFromParams(params: URLSearchParams): RenderInput {
  const knobs = (params.get('knobs') ?? '').split(',')
  const phosphor: PhosphorId = oneOf(PHOSPHOR_IDS, params.get('phosphor'), DEFAULT_SETTINGS.phosphor)
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    phosphor,
    brightness: unit(knobs[0] ?? null, DEFAULT_SETTINGS.brightness),
    glow: unit(knobs[1] ?? null, DEFAULT_SETTINGS.glow),
    interference: unit(knobs[2] ?? null, DEFAULT_SETTINGS.interference),
    sound: flag(params.get('sound')),
  }
  const pressed = Number(params.get('pressed') ?? '-1')
  const highlighted: ControlId | null = CONTROL_IDS.find((id) => id === params.get('highlight')) ?? null
  return {
    time: 0,
    grid: createCellGrid(1, 1),
    cursor: { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 },
    settings,
    signal: { ...STEADY_SIGNAL, power: unit(params.get('glow'), 1) },
    leds: { power: unit(params.get('power'), 1), activity: unit(params.get('activity'), 0), fault: unit(params.get('fault'), 0), call: unit(params.get('call'), 0) },
    controls: { pressedKey: Number.isInteger(pressed) ? pressed : -1, plateIn: flag(params.get('open')), highlighted },
    reducedMotion: false,
    ...PLAIN_SCENE,
    drawer: drawerFromParams(params),
    channels: channelsFromParams(params),
    keys: facesFromParams(params),
  }
}

export interface ChassisStage {
  readonly layout: ChassisLayout
  readonly pass: ChassisPass
  /** Draws the chassis once: stand-in screen glow, chassis pass, then onto the canvas over the lab background. */
  draw(input: RenderInput): void
  dispose(): void
}

/** The chassis pass on its own, with a stand-in gradient where the picture will be. */
export async function createChassisStage(context: LabContext, options: ChassisPassOptions = {}): Promise<ChassisStage> {
  const { device } = context.gpu
  const layout = computeLayout({ width: context.width, height: context.height }, formFromParams(context.params))
  const createChassis = await createChassisFactory(device, options)
  const pass = createChassis()
  const drawer = await createDrawerPass(device, createChassis())
  for (const part of [pass, drawer]) part.resize(layout, context.dpr)

  const module = device.createShaderModule({ label: 'chassis lab stage', code: `${frameWgsl}\n${STAGE_WGSL}` })
  const frameLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  })
  const stageLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  })
  const [glowPipeline, stagePipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs_glow', targets: [{ format: LIGHT_FORMAT }] },
    }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stageLayout] }),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs_stage', targets: [{ format: context.gpu.format }] },
    }),
  ])

  const frame = device.createBuffer({ size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const frameData = new Float32Array(FRAME_FLOATS)
  const glow = device.createTexture({
    format: LIGHT_FORMAT,
    size: GLOW_SIZE,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  })
  const glowView = glow.createView()
  const glowBindings = device.createBindGroup({ layout: frameLayout, entries: [{ binding: 0, resource: { buffer: frame } }] })
  const showAlpha = context.params.get('view') === 'alpha'

  const fill = (encoder: GPUCommandEncoder, view: GPUTextureView, pipeline: GPURenderPipeline, bindings: GPUBindGroup): void => {
    const renderPass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] })
    renderPass.setPipeline(pipeline)
    renderPass.setBindGroup(0, bindings)
    renderPass.draw(3)
    renderPass.end()
  }

  return {
    layout,
    pass,
    draw(input) {
      packFrame(frameData, layout, context.dpr, input, { dt: 1 / 60, frameIndex: 0 })
      // pad0 is free in the Frame struct; the lab borrows it to show the alpha channel.
      frameData[37] = showAlpha ? 1 : 0
      device.queue.writeBuffer(frame, 0, frameData)
      const encoder = device.createCommandEncoder()
      fill(encoder, glowView, glowPipeline, glowBindings)
      const passContext: PassContext = { device, encoder, frame, input, dt: 1 / 60 }
      const chassis = pass.encode(passContext, glowView)
      drawer.encode(passContext, glowView, chassis)
      const stageBindings = device.createBindGroup({
        layout: stageLayout,
        entries: [
          { binding: 0, resource: { buffer: frame } },
          { binding: 1, resource: chassis },
        ],
      })
      fill(encoder, context.gpu.context.getCurrentTexture().createView(), stagePipeline, stageBindings)
      device.queue.submit([encoder.finish()])
    },
    dispose() {
      pass.dispose()
      drawer.dispose()
      glow.destroy()
      frame.destroy()
    },
  }
}
