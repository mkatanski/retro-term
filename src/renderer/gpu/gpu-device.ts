/** Format of every intermediate light texture. */
export const LIGHT_FORMAT: GPUTextureFormat = 'rgba16float'

export interface Gpu {
  readonly device: GPUDevice
  readonly context: GPUCanvasContext
  /** Format of the canvas texture. rgba16float so highlights can exceed SDR white on HDR displays. */
  readonly format: GPUTextureFormat
}

export class GpuUnavailableError extends Error {
  override readonly name = 'GpuUnavailableError'
}

export async function initGpu(canvas: HTMLCanvasElement): Promise<Gpu> {
  if (!('gpu' in navigator)) throw new GpuUnavailableError('WebGPU is not available')
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (adapter === null) throw new GpuUnavailableError('No GPU adapter found')
  const device = await adapter.requestDevice({
    label: 'retro-term',
    requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
  })
  device.addEventListener('uncapturederror', (event) => {
    console.error(`WebGPU error: ${event.error.message}`)
  })
  const context = canvas.getContext('webgpu')
  if (context === null) throw new GpuUnavailableError('The canvas has no WebGPU context')
  const format: GPUTextureFormat = 'rgba16float'
  // colorSpace srgb: the last shader must write sRGB-encoded, premultiplied values.
  context.configure({ device, format, alphaMode: 'premultiplied', colorSpace: 'srgb', toneMapping: { mode: 'extended' } })
  return { device, context, format }
}
