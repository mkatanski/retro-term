import type { ChassisPass, DrawerPass, PassContext } from '../../contracts/render'
import { LIGHT_FORMAT } from '../../gpu/gpu-device'
import type { ChassisLayout, Size } from '../layout'
import { targetSize } from './bake-state'
import drawerWgsl from './drawer.wgsl?raw'
import { drawerRegion, DRAWER_BYTES, DRAWER_FLOATS, packDrawer } from './drawer-uniforms'

/** `panel` draws the drawer itself: a piece of chassis like the housing, with a texture of its own. */
export async function createDrawerPass(device: GPUDevice, panel: ChassisPass): Promise<DrawerPass> {
  const module = device.createShaderModule({ label: 'drawer', code: drawerWgsl })
  const over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
  const pipeline = await device.createRenderPipelineAsync({
    label: 'drawer',
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_drawer' },
    fragment: { module, entryPoint: 'fs_drawer', targets: [{ format: LIGHT_FORMAT, blend: { color: over, alpha: over } }] },
  })
  const buffer = device.createBuffer({ label: 'drawer', size: DRAWER_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const data = new Float32Array(DRAWER_FLOATS)
  let bindings = new WeakMap<GPUTextureView, GPUBindGroup>()
  let layout: ChassisLayout | null = null
  let dpr = 1
  let canvas: Size = { width: 1, height: 1 }

  const bindingsFor = (view: GPUTextureView): GPUBindGroup => {
    const known = bindings.get(view)
    if (known !== undefined) return known
    const group = device.createBindGroup({
      label: 'drawer', layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }, { binding: 1, resource: view }],
    })
    bindings.set(view, group)
    return group
  }

  return {
    resize(next, nextDpr) {
      layout = next
      dpr = nextDpr
      canvas = targetSize(next, nextDpr)
      bindings = new WeakMap()
      if (next.drawer !== null) panel.resize(next.drawer.panel, nextDpr)
    },
    encode(context: PassContext, screenGlow, chassis) {
      const out = context.input.drawer
      if (layout?.drawer == null || out <= 0) return
      const region = drawerRegion(layout, layout.drawer, dpr, out, canvas)
      if (region === null) return
      const view = panel.encode(context, screenGlow)
      packDrawer(data, layout, layout.drawer, dpr, out)
      device.queue.writeBuffer(buffer, 0, data)
      const pass = context.encoder.beginRenderPass({ label: 'drawer', colorAttachments: [{ view: chassis, loadOp: 'load', storeOp: 'store' }] })
      pass.setScissorRect(region.x, region.y, region.width, region.height)
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bindingsFor(view))
      pass.draw(3)
      pass.end()
    },
    dispose() {
      panel.dispose()
      buffer.destroy()
    },
  }
}
