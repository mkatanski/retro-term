import { readFileSync } from 'node:fs'
import { CURVATURE_FULL, CURVATURE_SUBTLE, displayToContent, SAG_FULL } from '../src/renderer/gpu/crt-geometry'
import { expect, test } from './support/fixtures'
import { difference, pixelAt } from './support/pixels'
import type { Terminal } from './support/terminal'

// Losing a GPU is reported by Chromium and by the app.
test.use({ allowedErrors: /gpu|device|adapter|context/i })

async function survives(term: Terminal, lose: () => Promise<void>): Promise<void> {
  await term.start("clear; printf '\\e[?25l'; print survivor-content; cat")
  await term.waitForText(/^survivor-content$/m)
  const { screen } = (await term.stats()).layout
  const before = await term.settledShot(screen)
  const shells = term.shellPids()
  const frames = (await term.stats()).frames
  await lose()
  await expect.poll(async () => (await term.stats()).frames, { timeout: 3_000 }).toBeGreaterThan(frames)
  // While the GPU process starts again there is nothing to take a picture of.
  const changed = (): Promise<number> => term.shot().then((after) => difference(before, after, screen).changed, () => 1)
  await expect.poll(changed, { timeout: 3_000 }).toBeLessThan(0.03)
  expect(term.shellPids()).toEqual(shells)
  await term.press('Control+c')
  await term.waitForPrompt()
}

test('APP-07 the picture comes back after the GPU device is lost', async ({ term }) => {
  await survives(term, () => term.page.evaluate(() => window.retroTermTest?.loseGpuDevice()))
})

test('APP-07 the picture comes back after the GPU process is killed', async ({ term }) => {
  await survives(term, async () => {
    const pid = await term.app.evaluate(({ app }) => app.getAppMetrics().find((metric) => metric.type === 'GPU')?.pid)
    if (pid === undefined) throw new Error('No GPU process')
    process.kill(pid, 'SIGKILL')
  })
})

test('APP-07 with no adapter a readable message offers Retry and Quit and the shell lives on', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_NO_GPU: '1' }, until: 'window' })
  await expect(term.root).toHaveAttribute('data-state', 'gpu-error')
  const message = term.page.getByTestId('message')
  await expect(message).toHaveRole('alert')
  await expect(message).toContainText(/GPU|graphics|WebGPU/i)
  await expect(message.getByRole('button', { name: 'Retry' })).toBeVisible()
  const box = await message.boundingBox()
  if (box === null) throw new Error('The message has no box')
  const shot = await term.shot()
  expect(pixelAt(shot, box.x + box.width / 2, box.y + box.height / 2).a).toBe(255)
  // APP-13: it fills the window, like the monitor that it stands for.
  expect(pixelAt(shot, 0, box.height / 2).a).toBe(255)
  expect(pixelAt(shot, box.width / 2, 0).a).toBe(255)
  expect(pixelAt(shot, 0, 0).a).toBe(0)
  await expect.poll(() => term.shellPids().length).toBe(1)
  const closed = term.app.waitForEvent('close')
  await message.getByRole('button', { name: 'Quit' }).click()
  await closed
})

test('CRT-01 the shader and the mouse mapping bend the glass alike', async ({ term }) => {
  const side = 33
  const warps = [[CURVATURE_FULL, SAG_FULL], [CURVATURE_SUBTLE, 0], [0, 0]] as const
  const points = Array.from({ length: side * side }, (_, index) => ({ x: (index % side) / (side - 1), y: Math.floor(index / side) / (side - 1) }))
  const inputs = warps.flatMap(([curvature, sag]) => points.map(({ x, y }) => [x, y, curvature, sag])).flat()
  const code = `${readFileSync('src/renderer/gpu/crt-geometry.wgsl', 'utf8')}
@group(0) @binding(0) var<storage, read_write> points: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let point = points[id.x];
  points[id.x] = vec4f(display_to_content(point.xy, point.z, point.w), point.zw);
}`
  const outputs = await term.page.evaluate(async ({ code: wgsl, inputs: values }) => {
    const device = await (await navigator.gpu.requestAdapter())?.requestDevice()
    if (device === undefined) throw new Error('No GPU')
    const data = new Float32Array(values)
    const storage = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC })
    const result = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(storage, 0, data)
    const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: wgsl }) } })
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: storage } }] }))
    pass.dispatchWorkgroups(data.length / 4)
    pass.end()
    encoder.copyBufferToBuffer(storage, 0, result, 0, data.byteLength)
    device.queue.submit([encoder.finish()])
    await result.mapAsync(GPUMapMode.READ)
    const read = [...new Float32Array(result.getMappedRange())]
    device.destroy()
    return read
  }, { code, inputs })
  const worst = warps.flatMap(([curvature, sag], set) => points.map((point, index) => {
    const at = (set * points.length + index) * 4
    const expected = displayToContent(point, curvature, sag)
    return Math.max(Math.abs((outputs[at] ?? Number.NaN) - expected.x), Math.abs((outputs[at + 1] ?? Number.NaN) - expected.y))
  }))
  expect(worst).toHaveLength(3 * side * side)
  expect(Math.max(...worst)).toBeLessThan(0.0001)
})

test('NFR-05 resizing leaves no textures behind', async ({ term }) => {
  await term.page.evaluate(() => {
    const counts = { live: 0 }
    const [device, texture] = [GPUDevice.prototype, GPUTexture.prototype]
    const create = Object.getOwnPropertyDescriptor(device, 'createTexture')?.value as (this: GPUDevice, descriptor: GPUTextureDescriptor) => GPUTexture
    const destroy = Object.getOwnPropertyDescriptor(texture, 'destroy')?.value as (this: GPUTexture) => undefined
    device.createTexture = function createTexture(this: GPUDevice, descriptor: GPUTextureDescriptor): GPUTexture {
      counts.live += 1
      return create.call(this, descriptor)
    }
    texture.destroy = function destroyTexture(this: GPUTexture): undefined {
      counts.live -= 1
      return destroy.call(this)
    }
    Object.assign(window, { textureCounts: counts })
  })
  const live = (): Promise<number> => term.page.evaluate(() => (window as unknown as { textureCounts: { live: number } }).textureCounts.live)
  /** Resizes and lets a frame of that size be drawn. */
  const resize = async (width: number, height: number): Promise<void> => {
    const { frames } = await term.stats()
    await term.resizeWindow(width, height)
    await expect.poll(async () => (await term.stats()).frames).toBeGreaterThan(frames + 1)
  }
  // The first round replaces what was created before anyone counted.
  await resize(1000, 700)
  const before = await live()
  for (let round = 0; round < 10; round += 1) {
    await resize(900, 640)
    await resize(1000, 700)
  }
  // The glyph atlas may have grown once.
  await expect.poll(live).toBeLessThanOrEqual(before + 1)
})
