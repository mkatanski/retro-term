import { createCrtRig } from '../../gpu/crt/lab/crt-rig'
import { createFrameProfiler } from '../../gpu/crt/pass-profiler'
import { REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'

const WARM_UP_FRAMES = 20
const MEASURED_FRAMES = 90

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0

/**
 * Times the phosphor, burn-in, bloom and composite passes with GPU timestamp queries and reports the result
 * as a console warning (`pnpm shot` prints those). Takes the options of the `crt` scene, and ?burning=1 to run the
 * burn-in pass, which has a step to do about once a second, in every frame.
 *
 * The number that counts is the span from the start of the first pass to the end of the last one.
 * The GPU works on several passes at once, so the per-pass times overlap and add up to more than that.
 */
const scene: LabScene = {
  async render(context) {
    const profiler = createFrameProfiler(context.gpu.device)
    if (profiler === null) throw new Error('This device has no timestamp-query feature')
    const rig = await createCrtRig(context, profiler)
    rig.setText(REFERENCE_TEXT)
    const burning = context.params.get('burning') === '1'

    const spans: number[] = []
    const perPass = new Map<string, number[]>()
    for (let index = 0; index < WARM_UP_FRAMES + MEASURED_FRAMES; index += 1) {
      if (burning) rig.age(1)
      rig.frame(1 / 120)
      const { passes, span } = await profiler.read()
      if (index < WARM_UP_FRAMES) continue
      spans.push(span)
      for (const pass of passes) perPass.set(pass.label, [...(perPass.get(pass.label) ?? []), pass.milliseconds])
    }
    const sorted = [...spans].sort((a, b) => a - b)
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0
    const size = `${context.canvas.width}x${context.canvas.height}`
    const detail = [...perPass].map(([label, values]) => `${label} ${median(values).toFixed(2)}`).join(', ')
    console.warn(`crt-perf ${size}: all CRT passes take ${median(spans).toFixed(2)} ms of GPU time (p95 ${p95.toFixed(2)} ms) over ${spans.length} frames`)
    console.warn(`crt-perf per pass, overlapping: ${detail}`)
    profiler.dispose()
    rig.dispose()
  },
}

export default scene
