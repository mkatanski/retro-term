import type { VectorScene } from '../../contracts/pictures'
import { createProgressLine, type Progress, type ProgressState } from '../../progress'
import { gridFromLines, REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

const STATES: readonly ProgressState[] = ['value', 'error', 'unknown', 'paused']

/**
 * The line of light above the text, TERM-13. Options besides those of settingsFromParams: state=value (error, unknown,
 * paused), value=60, still=1 (nothing may move), t=1 (seconds since the program has said so).
 */
const scene: LabScene = {
  render(context) {
    const { params } = context
    const settings = settingsFromParams(params)
    const state = STATES.find((known) => known === params.get('state')) ?? 'value'
    const progress: Progress = { state, value: state === 'unknown' || params.get('value') === 'none' ? null : Number(params.get('value') ?? 60) }
    return showMonitor(context, settings, ({ metrics, layout }) => {
      const line = createProgressLine()
      const view = { width: layout.screen.width, scale: layout.scale, originX: metrics.originX, still: params.get('still') === '1' }
      line.frame(0, scene, progress, view)
      const vectors: VectorScene | null = line.frame(Number(params.get('t') ?? 1), scene, progress, view)
      const text = [`ąĄĘ${'Ń'.repeat(200)}`, ...REFERENCE_TEXT]
      return { grid: gridFromLines(text, metrics.cols, metrics.rows), vectors }
    })
  },
}

export default scene
