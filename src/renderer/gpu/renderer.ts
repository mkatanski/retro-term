import type { ChassisLayout } from '../chassis/layout'
import { createChassisFactory, createDrawerPass } from '../chassis/pass'
import type { PassContext, RenderInput, Resizable } from '../contracts/render'
import { createBloomPass, createBurnInPass, createCompositePass, createPhosphorPass } from './crt'
import { FRAME_BYTES, FRAME_FLOATS, packFrame } from './frame-uniforms'
import { initGpu, type Gpu } from './gpu-device'
import { createPicturePass } from './pictures'
import { createTextPass } from './text'

const MAX_DT = 0.1

export interface RenderView {
  readonly layout: ChassisLayout
  /** Device px per CSS px. */
  readonly dpr: number
  readonly fontSize: number
}

/** Draws the whole monitor into a canvas. Everything it owns lives and dies with one GPU device. */
export interface Renderer {
  /** See Gpu.name. */
  readonly gpu: string
  /** Takes effect with the next draw(). */
  setView(view: RenderView): void
  /** Brightest value the display shows, in units of SDR white. */
  setHeadroom(headroom: number): void
  draw(input: RenderInput): void
  /** Lets the phosphor age as if the picture shown now had stood there this much longer. Shows in the next draw(). */
  ageBurnIn(seconds: number): void
  /** Resolves with the reason when the device is lost without dispose(). */
  readonly lost: Promise<string>
  /** Destroys the device as a driver reset would, for tests. */
  loseDevice(): void
  dispose(): void
}

export interface RendererOptions {
  /** Snow, jitter and the hum bar stand still and only ageBurnIn() burns the picture in, so that a test can compare two pictures. */
  readonly still: boolean
}

/** Rejects with GpuUnavailableError when the machine has no usable GPU. */
export async function createRenderer(canvas: HTMLCanvasElement, view: RenderView, options: RendererOptions): Promise<Renderer> {
  const gpu = await initGpu(canvas)
  try {
    return await assemble(gpu, canvas, view, options)
  } catch (error) {
    gpu.device.destroy()
    throw error
  }
}

async function assemble({ name, device, context, format }: Gpu, canvas: HTMLCanvasElement, initial: RenderView, { still }: RendererOptions): Promise<Renderer> {
  const [text, pictures, createChassis] = await Promise.all([
    createTextPass(device, initial.fontSize), createPicturePass(device), createChassisFactory(device),
  ])
  const chassis = createChassis()
  const drawer = await createDrawerPass(device, createChassis())
  const phosphor = createPhosphorPass(device)
  const burnIn = createBurnInPass(device, { still })
  const bloom = createBloomPass(device)
  const composite = createCompositePass(device, format)
  const passes: readonly Resizable[] = [text, pictures, phosphor, burnIn, bloom, chassis, drawer, composite]

  const frame = device.createBuffer({ label: 'frame', size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const frameData = new Float32Array(FRAME_FLOATS)
  let view = initial
  let frameIndex = 0
  let drawnAt: number | null = null
  let disposed = false
  let resized = false

  const resize = (): void => {
    const { layout, dpr } = view
    canvas.width = Math.max(1, Math.round(layout.window.width * dpr))
    canvas.height = Math.max(1, Math.round(layout.window.height * dpr))
    for (const pass of passes) pass.resize(layout, dpr)
  }
  resize()

  /** Only here is it known how long the last picture, whose textures now go, has stood on the tube. */
  const leaveOldSize = (time: number): void => {
    const encoder = device.createCommandEncoder({ label: 'before a resize' })
    burnIn.settle(encoder, time)
    device.queue.submit([encoder.finish()])
    resize()
    resized = false
  }

  return {
    gpu: name,
    setView(next) {
      const { layout, dpr, fontSize } = view
      view = next
      if (next.fontSize !== fontSize) text.setFontSize(next.fontSize)
      if (next.layout !== layout || next.dpr !== dpr) resized = true
    },
    setHeadroom(headroom) {
      composite.setHeadroom(headroom)
    },
    draw(input) {
      if (resized) leaveOldSize(input.time)
      const dt = Math.min(MAX_DT, Math.max(0, input.time - (drawnAt ?? input.time)))
      drawnAt = input.time
      if (!still) frameIndex += 1
      packFrame(frameData, view.layout, view.dpr, still ? { ...input, time: 0 } : input, { dt, frameIndex })
      device.queue.writeBuffer(frame, 0, frameData)

      const encoder = device.createCommandEncoder({ label: 'frame' })
      const pass: PassContext = { device, encoder, frame, input, dt }
      const light = phosphor.encode(pass, pictures.encode(pass, text.encode(pass)))
      const ghost = burnIn.encode(pass, light)
      const halo = bloom.encode(pass, light)
      const body = chassis.encode(pass, halo)
      drawer.encode(pass, halo, body)
      composite.encode(pass, { phosphor: light, bloom: halo, chassis: body, burnIn: ghost }, context.getCurrentTexture().createView())
      device.queue.submit([encoder.finish()])
    },
    ageBurnIn(seconds) {
      burnIn.age(seconds)
    },
    lost: new Promise((resolve) => {
      void device.lost.then(({ message }) => {
        if (!disposed) resolve(message === '' ? 'unknown reason' : message)
      })
    }),
    loseDevice() {
      device.destroy()
    },
    dispose() {
      disposed = true
      for (const pass of passes) pass.dispose()
      frame.destroy()
      device.destroy()
    },
  }
}
