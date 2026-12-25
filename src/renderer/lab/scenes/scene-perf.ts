import { nextView } from '../../app/view'
import { PLAIN_SCENE, UNTOUCHED, type RenderInput } from '../../contracts/render'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { createPicturePass } from '../../gpu/pictures'
import { createStage } from '../../scene'
import { FULL_SCENES } from '../../scene/lab/full-scenes'
import { REFERENCE_TEXT, gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

const WARM_UP_FRAMES = 60
const MEASURED_FRAMES = 240
const STEP = 1 / 30
/** Picture passes timed together: the clock of the page has steps of 0.1 ms. */
const PASSES = 20

const at = (values: readonly number[], share: number): number => [...values].sort((a, b) => a - b)[Math.floor(values.length * share)] ?? Number.NaN

/**
 * Times scenes that are as full as programs may make them (API-08) and reports through console.warn, which `pnpm shot`
 * prints: building a frame on the CPU, by itself and right after the whole scene was shown anew, and drawing its
 * strokes on the GPU, less what a picture with one stroke takes. ?only= names one of FULL_SCENES.
 */
const scene: LabScene = {
  async render({ gpu: { device }, width, height, dpr, params }) {
    const settings = settingsFromParams(params)
    const { layout, metrics } = nextView(null, { width, height }, dpr, settings.fontSize)
    const under = gridFromLines(REFERENCE_TEXT, metrics.cols, metrics.rows)
    const pass = await createPicturePass(device)
    pass.resize(layout, dpr)
    const texture = device.createTexture({
      size: { width: Math.round(layout.screen.width * dpr), height: Math.round(layout.screen.height * dpr) }, format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    })
    const text = texture.createView()
    const frame = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM })

    const drawTime = async (vectors: RenderInput['vectors']): Promise<number> => {
      const input: RenderInput = {
        ...PLAIN_SCENE, time: 0, grid: under, vectors, settings, signal: STEADY_SIGNAL, controls: UNTOUCHED, reducedMotion: false,
        leds: { power: 1, activity: 0, fault: 0, call: 0 },
        cursor: { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 },
      }
      const times: number[] = []
      for (let round = 0; round < 12; round += 1) {
        const encoder = device.createCommandEncoder()
        for (let index = 0; index < PASSES; index += 1) pass.encode({ device, encoder, frame, input, dt: STEP }, text)
        const start = performance.now()
        device.queue.submit([encoder.finish()])
        await device.queue.onSubmittedWorkDone()
        times.push((performance.now() - start) / PASSES)
      }
      return at(times, 0.5)
    }
    const plain = await drawTime({ strokes: new Float32Array([1, 1, 2, 2, 1, 1, 0, 0]), count: 1, revision: 1 })

    for (const [name, full] of Object.entries(FULL_SCENES)) {
      if ((params.get('only') ?? name) !== name) continue
      const stage = createStage()
      stage.show('full', full, 0)
      const measure = (isCalled: boolean): number[] => {
        const times: number[] = []
        for (let index = 0; index < WARM_UP_FRAMES + MEASURED_FRAMES; index += 1) {
          const t = (index + (isCalled ? 1000 : 0)) * STEP
          const start = performance.now()
          if (isCalled) stage.show('full', { ...full, elements: full.elements.map((element) => ({ ...element })) }, t)
          stage.frame(t, under, { metrics, scale: layout.scale, still: false, tube: settings })
          const time = performance.now() - start
          stage.painted()
          if (index >= WARM_UP_FRAMES) times.push(time)
        }
        return times
      }
      const [alone, called] = [measure(false), measure(true)]
      const { vectors } = stage.frame(1e4, under, { metrics, scale: layout.scale, still: false, tube: settings })
      const drawing = (await drawTime(vectors)) - plain
      const words = (times: readonly number[]): string => `median ${at(times, 0.5).toFixed(2)} p95 ${at(times, 0.95).toFixed(2)} worst ${Math.max(...times).toFixed(2)} ms`
      console.warn(`scene-perf ${name}: ${vectors?.count ?? 0} strokes; frame ${words(alone)}; shown anew ${words(called)}; GPU ${drawing.toFixed(2)} ms`)
    }
    pass.dispose()
    texture.destroy()
    frame.destroy()
  },
}

export default scene
