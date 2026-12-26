import { computeLayout } from '../../chassis/layout'
import type { ChassisStage as StageName } from '../../chassis/pass'
import { formFromParams } from '../form'
import type { LabScene } from '../lab-scene'
import { createChassisStage, inputFromParams } from './chassis-stage'

const ROUNDS = 40

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN

/**
 * Measures the chassis pass on the GPU with timestamp queries and reports through console.warn, which `pnpm shot` prints:
 * the two bake passes once, then the per-frame light pass.
 */
const scene: LabScene = {
  async render(context) {
    const { device } = context.gpu
    // Light passes timed together in one round, so the 0.1 ms steps of the browser's timestamps average out.
    // ?passes=1 times single passes instead, without the lab's own passes in between.
    const PASSES_PER_ROUND = Math.max(1, Math.round(Number(context.params.get('passes') ?? '8')) || 8)
    if (!device.features.has('timestamp-query')) {
      console.warn('chassis-perf: this GPU has no timestamp-query, nothing measured')
      const plain = await createChassisStage(context)
      plain.draw(inputFromParams(context.params))
      return
    }

    // Queries 0-1 material, 2-3 relief, 4-5 first and last light pass of a round.
    const querySet = device.createQuerySet({ type: 'timestamp', count: 6 })
    const resolved = device.createBuffer({ size: 48, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
    const readable = device.createBuffer({ size: 48, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
    let lightIndex = 0
    const stage = await createChassisStage(context, {
      timestampWrites(name: StageName): GPURenderPassTimestampWrites | undefined {
        if (name === 'material') return { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
        if (name === 'relief') return { querySet, beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 }
        lightIndex += 1
        const begin = lightIndex === 1 ? { beginningOfPassWriteIndex: 4 } : {}
        const end = lightIndex === PASSES_PER_ROUND ? { endOfPassWriteIndex: 5 } : {}
        return lightIndex === 1 || lightIndex === PASSES_PER_ROUND ? { querySet, ...begin, ...end } : undefined
      },
    })
    const input = inputFromParams(context.params)

    const read = async (): Promise<number[]> => {
      const encoder = device.createCommandEncoder()
      encoder.resolveQuerySet(querySet, 0, 6, resolved, 0)
      encoder.copyBufferToBuffer(resolved, 0, readable, 0, 48)
      device.queue.submit([encoder.finish()])
      await readable.mapAsync(GPUMapMode.READ)
      const times = [...new BigUint64Array(readable.getMappedRange().slice(0))].map(Number)
      readable.unmap()
      return times
    }
    const milliseconds = (times: readonly number[], begin: number, end: number): number =>
      ((times[end] ?? Number.NaN) - (times[begin] ?? Number.NaN)) / 1e6

    // The first draw bakes; its light pass is the first of PASSES_PER_ROUND, so finish the round before reading.
    stage.draw(input)
    for (let pass = 1; pass < PASSES_PER_ROUND; pass += 1) stage.draw(input)
    const first = await read()
    const material = milliseconds(first, 0, 1)
    const relief = milliseconds(first, 2, 3)

    const light: number[] = []
    for (let round = 0; round < ROUNDS; round += 1) {
      lightIndex = 0
      for (let pass = 0; pass < PASSES_PER_ROUND; pass += 1) stage.draw(input)
      light.push(milliseconds(await read(), 4, 5) / PASSES_PER_ROUND)
    }

    // Bake again on a warm GPU, as happens while the window is being resized: another size, then back.
    stage.pass.resize(computeLayout({ width: context.width - 1, height: context.height }, formFromParams(context.params)), context.dpr)
    stage.pass.resize(stage.layout, context.dpr)
    lightIndex = 0
    stage.draw(input)
    const warm = await read()

    const size = `${Math.round(context.width * context.dpr)}x${Math.round(context.height * context.dpr)}`
    console.warn(
      `chassis-perf ${size}: first bake material ${material.toFixed(2)} ms + relief ${relief.toFixed(2)} ms, ` +
        `bake on a warm GPU ${milliseconds(warm, 0, 1).toFixed(2)} ms + ${milliseconds(warm, 2, 3).toFixed(2)} ms; ` +
        `light pass median ${median(light).toFixed(3)} ms, worst ${Math.max(...light).toFixed(3)} ms ` +
        `(${ROUNDS} rounds of ${PASSES_PER_ROUND} frames; with more than one frame a round the lab's own two passes are included)`,
    )
    querySet.destroy()
    resolved.destroy()
    readable.destroy()
  },
}

export default scene
