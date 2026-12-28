import type { Plate, ScreenArea } from '../../contracts/pictures'
import { LIGHT_FORMAT } from '../gpu-device'
import plateWgsl from './plate.wgsl?raw'

interface Surface {
  /** Device px of the light texture. */
  readonly width: number
  readonly height: number
  readonly dpr: number
}

/** Takes the light away behind what stands in front of the pictures. */
export interface PlatePainter {
  paint(pass: GPURenderPassEncoder, plates: readonly Plate[], surface: Surface): void
}

/** So much of the light that is there already stays, see setBlendConstant() below. */
const KEEPS_LIGHT: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'constant' }, alpha: { srcFactor: 'one', dstFactor: 'zero' } }

const within = (value: number, most: number): number => Math.min(most, Math.max(0, Math.round(value)))

/** In device px, cut to the surface: a scissor must not reach beyond it. */
export function scissorOf({ x, y, width, height }: ScreenArea, surface: Surface): ScreenArea {
  const { dpr } = surface
  const [left, right] = [within(x * dpr, surface.width), within((x + width) * dpr, surface.width)]
  const [top, bottom] = [within(y * dpr, surface.height), within((y + height) * dpr, surface.height)]
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export async function createPlatePainter(device: GPUDevice): Promise<PlatePainter> {
  const module = device.createShaderModule({ label: 'plates', code: plateWgsl })
  const pipeline = await device.createRenderPipelineAsync({
    label: 'plates', layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: LIGHT_FORMAT, blend: KEEPS_LIGHT }] }, primitive: { topology: 'triangle-list' },
  })
  return {
    paint(pass, plates, surface) {
      if (plates.length === 0) return
      pass.setPipeline(pipeline)
      for (const plate of plates) {
        const { x, y, width, height } = scissorOf(plate, surface)
        const { light = 0 } = plate
        pass.setScissorRect(x, y, width, height)
        pass.setBlendConstant([light, light, light, 1])
        pass.draw(3)
      }
    },
  }
}
