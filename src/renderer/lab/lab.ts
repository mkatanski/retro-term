import { initGpu } from '../gpu/gpu-device'
import type { LabScene } from './lab-scene'

const scenes = import.meta.glob<{ default: LabScene }>('./scenes/*.ts')

async function run(): Promise<void> {
  const params = new URLSearchParams(location.search)
  const name = params.get('scene') ?? ''
  const load = scenes[`./scenes/${name}.ts`]
  if (load === undefined) throw new Error(`Unknown scene "${name}". Known: ${Object.keys(scenes).join(', ')}`)
  const canvas = document.querySelector<HTMLCanvasElement>('#lab')
  if (canvas === null) throw new Error('Missing canvas')

  const dpr = window.devicePixelRatio
  canvas.width = Math.round(innerWidth * dpr)
  canvas.height = Math.round(innerHeight * dpr)
  const gpu = await initGpu(canvas)
  const scene = (await load()).default
  await scene.render({ gpu, canvas, width: innerWidth, height: innerHeight, dpr, params })
  await gpu.device.queue.onSubmittedWorkDone()
}

run().then(
  () => { document.documentElement.dataset.lab = 'ready' },
  (error: unknown) => {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error))
    document.documentElement.dataset.lab = 'failed'
  },
)
