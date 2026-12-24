import { createCrtRig } from '../../gpu/crt/lab/crt-rig'
import { REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'

const FRAME = 1 / 120

/**
 * Afterglow. The rows of the reference text are erased one by one from the top, `?step=` ms apart
 * (default 40), so the picture shows trails of every age at once: the top row was erased first and
 * is nearly gone, the last erased row is still bright. The bottom row is never erased, for comparison.
 * Takes the options of the `crt` scene too.
 */
const scene: LabScene = {
  async render(context) {
    const rig = await createCrtRig(context)
    const step = Math.min(1000, Math.max(1, Number(context.params.get('step') ?? '') || 40)) / 1000
    const lines: string[] = [...REFERENCE_TEXT]
    rig.setText(lines)
    rig.frame(FRAME)
    const lastErased = lines.length - 2
    for (let row = 0; row <= lastErased; row += 1) {
      lines[row] = ''
      rig.setText(lines)
      const frames = row === lastErased ? 1 : Math.max(1, Math.round(step / FRAME))
      for (let index = 0; index < frames; index += 1) rig.frame(FRAME)
    }
  },
}

export default scene
