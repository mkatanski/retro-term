import type { ButtonFace } from '../../contracts/buttons'
import type { ChassisPass, PassContext } from '../../contracts/render'
import { LIGHT_FORMAT } from '../../gpu/gpu-device'
import type { ChassisPlan } from '../layout'
import { createBakeState, targetSize } from './bake-state'
import { CHASSIS_BYTES, CHASSIS_FLOATS, packChassis } from './chassis-uniforms'
import chassisWgsl from './chassis.wgsl?raw'
import { DYNAMICS_BYTES, DYNAMICS_FLOATS, packDynamics } from './dynamics'
import { rasteriseLabels } from './label-atlas'
import { computeLabels, packLabelAtlas } from './labels'
import lightWgsl from './light.wgsl?raw'
import materialWgsl from './material.wgsl?raw'
import noiseWgsl from './noise.wgsl?raw'
import reliefWgsl from './relief.wgsl?raw'
import shapesWgsl from './shapes.wgsl?raw'

export type ChassisStage = 'material' | 'relief' | 'light'

export interface ChassisPassOptions {
  /** Lets a profiler time each stage with timestamp queries. */
  readonly timestampWrites?: (stage: ChassisStage) => GPURenderPassTimestampWrites | undefined
}

type Pipelines = Readonly<Record<ChassisStage, GPURenderPipeline>>

const ALBEDO_FORMAT: GPUTextureFormat = 'rgba8unorm-srgb'
const HEIGHT_FORMAT: GPUTextureFormat = 'rg16float'
const RELIEF_FORMAT: GPUTextureFormat = 'rgba8unorm'
const ATLAS_FORMAT: GPUTextureFormat = 'r8unorm'

/** Everything that exists for one plan. */
interface Targets {
  readonly textures: readonly GPUTexture[]
  readonly albedo: GPUTextureView
  readonly height: GPUTextureView
  readonly relief: GPUTextureView
  readonly output: GPUTextureView
  readonly atlas: GPUTextureView
  readonly materialBindings: GPUBindGroup
  readonly reliefBindings: GPUBindGroup
}

const shader = (device: GPUDevice, label: string, ...parts: readonly string[]): GPUShaderModule =>
  device.createShaderModule({ label, code: parts.join('\n') })

/**
 * Makes pieces of the monitor's body that share their pipelines. The material and its relief are baked into textures when
 * the plan changes; every frame only lights them and draws the moving parts and the words above the keys on top.
 */
export async function createChassisFactory(device: GPUDevice, options: ChassisPassOptions = {}): Promise<() => ChassisPass> {
  const materialModule = shader(device, 'chassis material', chassisWgsl, noiseWgsl, shapesWgsl, materialWgsl)
  const reliefModule = shader(device, 'chassis relief', chassisWgsl, shapesWgsl, reliefWgsl)
  const lightModule = shader(device, 'chassis light', chassisWgsl, noiseWgsl, shapesWgsl, lightWgsl)

  const [materialPipeline, reliefPipeline, lightPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      label: 'chassis material',
      layout: 'auto',
      vertex: { module: materialModule, entryPoint: 'vs_bake' },
      fragment: { module: materialModule, entryPoint: 'fs_material', targets: [{ format: ALBEDO_FORMAT }, { format: HEIGHT_FORMAT }] },
    }),
    device.createRenderPipelineAsync({
      label: 'chassis relief',
      layout: 'auto',
      vertex: { module: reliefModule, entryPoint: 'vs_bake' },
      fragment: { module: reliefModule, entryPoint: 'fs_relief', targets: [{ format: RELIEF_FORMAT }] },
    }),
    device.createRenderPipelineAsync({
      label: 'chassis light',
      layout: 'auto',
      vertex: { module: lightModule, entryPoint: 'vs_light' },
      fragment: { module: lightModule, entryPoint: 'fs_light', targets: [{ format: LIGHT_FORMAT }] },
    }),
  ])

  const pipelines: Pipelines = { material: materialPipeline, relief: reliefPipeline, light: lightPipeline }
  return () => assemble(device, pipelines, options)
}

export const createChassisPass = async (device: GPUDevice, options: ChassisPassOptions = {}): Promise<ChassisPass> =>
  (await createChassisFactory(device, options))()

function assemble(device: GPUDevice, pipelines: Pipelines, options: ChassisPassOptions): ChassisPass {
  const uniform = (label: string, size: number): GPUBuffer =>
    device.createBuffer({ label, size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const chassisBuffer = uniform('chassis layout', CHASSIS_BYTES)
  const dynamicsBuffer = uniform('chassis dynamics', DYNAMICS_BYTES)
  const chassisData = new Float32Array(CHASSIS_FLOATS)
  const dynamicsData = new Float32Array(DYNAMICS_FLOATS)
  const linear = device.createSampler({ label: 'chassis linear', magFilter: 'linear', minFilter: 'linear' })

  const state = createBakeState()
  let targets: Targets | null = null
  /** Writes the words into the atlas: all of them, since they are few and change seldom. */
  let printLabels: (keys: readonly string[]) => void = () => undefined
  let printed: readonly string[] = []
  // One bind group per screen-glow view; the bloom pass may hand over a different view on alternate frames.
  let lightBindings = new WeakMap<GPUTextureView, GPUBindGroup>()

  const release = (): void => {
    targets?.textures.forEach((texture) => { texture.destroy() })
    targets = null
    lightBindings = new WeakMap()
  }

  const build = (layout: ChassisPlan, dpr: number): Targets => {
    const size = targetSize(layout, dpr)
    const atlasLayout = packLabelAtlas(computeLabels(layout), dpr)
    packChassis(chassisData, layout, dpr, atlasLayout.cells)
    device.queue.writeBuffer(chassisBuffer, 0, chassisData)

    const texture = (label: string, format: GPUTextureFormat, width: number, height: number, usage: number): GPUTexture =>
      device.createTexture({ label, format, size: { width, height }, usage })
    const surface = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    const albedo = texture('chassis albedo', ALBEDO_FORMAT, size.width, size.height, surface)
    const height = texture('chassis height', HEIGHT_FORMAT, size.width, size.height, surface)
    const relief = texture('chassis relief', RELIEF_FORMAT, size.width, size.height, surface)
    const output = texture('chassis output', LIGHT_FORMAT, size.width, size.height, surface)
    const atlas = texture('chassis labels', ATLAS_FORMAT, atlasLayout.width, atlasLayout.height, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST)
    printLabels = (keys) => {
      printed = keys
      device.queue.writeTexture(
        { texture: atlas },
        rasteriseLabels(packLabelAtlas(computeLabels(layout, keys), dpr)),
        { bytesPerRow: atlasLayout.width, rowsPerImage: atlasLayout.height },
        { width: atlasLayout.width, height: atlasLayout.height },
      )
    }
    printLabels(printed)
    const atlasView = atlas.createView()

    const heightView = height.createView()
    return {
      textures: [albedo, height, relief, output, atlas],
      albedo: albedo.createView(),
      height: heightView,
      relief: relief.createView(),
      output: output.createView(),
      atlas: atlasView,
      materialBindings: device.createBindGroup({
        label: 'chassis material',
        layout: pipelines.material.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: chassisBuffer } },
          { binding: 1, resource: atlasView },
        ],
      }),
      reliefBindings: device.createBindGroup({
        label: 'chassis relief',
        layout: pipelines.relief.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: chassisBuffer } },
          { binding: 1, resource: heightView },
          { binding: 2, resource: linear },
        ],
      }),
    }
  }

  const draw = (
    encoder: GPUCommandEncoder,
    stage: ChassisStage,
    bindings: GPUBindGroup,
    views: readonly GPUTextureView[],
  ): void => {
    const timestampWrites = options.timestampWrites?.(stage)
    const pass = encoder.beginRenderPass({
      label: `chassis ${stage}`,
      colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      ...(timestampWrites === undefined ? {} : { timestampWrites }),
    })
    pass.setPipeline(pipelines[stage])
    pass.setBindGroup(0, bindings)
    pass.draw(3)
    pass.end()
  }

  const lightGroup = (current: Targets, glow: GPUTextureView): GPUBindGroup => {
    const known = lightBindings.get(glow)
    if (known !== undefined) return known
    const group = device.createBindGroup({
      label: 'chassis light',
      layout: pipelines.light.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: chassisBuffer } },
        { binding: 1, resource: { buffer: dynamicsBuffer } },
        { binding: 2, resource: current.albedo },
        { binding: 3, resource: current.relief },
        { binding: 4, resource: glow },
        { binding: 5, resource: linear },
        { binding: 6, resource: current.height },
        { binding: 7, resource: current.atlas },
      ],
    })
    lightBindings.set(glow, group)
    return group
  }

  const updateLegends = (keys: readonly ButtonFace[]): void => {
    const legends = keys.map(({ legend }) => legend)
    if (legends.length !== printed.length || legends.some((legend, index) => legend !== printed[index])) printLabels(legends)
  }

  return {
    resize(layout: ChassisPlan, dpr: number): void {
      if (!state.resize(layout, dpr)) return
      release()
      targets = build(layout, dpr)
    },

    encode(context: PassContext, screenGlow: GPUTextureView): GPUTextureView {
      if (targets === null) throw new Error('The chassis pass was asked to draw before it was given a size')
      if (state.takeBake()) {
        draw(context.encoder, 'material', targets.materialBindings, [targets.albedo, targets.height])
        draw(context.encoder, 'relief', targets.reliefBindings, [targets.relief])
      }
      updateLegends(context.input.keys)
      packDynamics(dynamicsData, context.input)
      device.queue.writeBuffer(dynamicsBuffer, 0, dynamicsData)
      draw(context.encoder, 'light', lightGroup(targets, screenGlow), [targets.output])
      return targets.output
    },

    dispose(): void {
      release()
      chassisBuffer.destroy()
      dynamicsBuffer.destroy()
    },
  }
}
