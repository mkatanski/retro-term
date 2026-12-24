import type { Gpu } from '../gpu/gpu-device'

export interface LabContext {
  readonly gpu: Gpu
  readonly canvas: HTMLCanvasElement
  /** CSS px. */
  readonly width: number
  readonly height: number
  readonly dpr: number
  /** Query string of the page, for scene options such as ?phosphor=green. */
  readonly params: URLSearchParams
}

/**
 * A still picture used to look at one part of the renderer in isolation.
 * Each file in lab/scenes/ default-exports one; its file name is the scene name.
 * `render` resolves once the final frame was submitted.
 */
export interface LabScene {
  render(context: LabContext): Promise<void>
}
