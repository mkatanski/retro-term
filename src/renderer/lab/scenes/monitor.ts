import { createSecureSign } from '../../app/secure-sign'
import { StrokeList } from '../../gpu/pictures'
import { gridFromLines, REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

/** Long enough for the light of the sign to be steady. */
const LONG = 10

/** The complete monitor with text and, with ?vectors=1, line drawing; ?secure=1: secure keyboard entry is on. Options: see settingsFromParams. */
const scene: LabScene = {
  render(context) {
    const drawing = new StrokeList()
    return showMonitor(context, settingsFromParams(context.params), ({ metrics, layout }) => {
      const { width, height } = layout.screen
      const [cx, cy, radius] = [width * 0.72, height * 0.62, height * 0.26]
      for (const [ring, light] of [[1, 1], [0.66, 0.5], [0.33, 0.3]] as const) drawing.circle(cx, cy, radius * ring, { width: 1.5, light })
      for (let step = 0; step < 36; step += 1) drawing.line(cx, cy, cx + radius * Math.sin(step / 36), cy - radius * Math.cos(step / 36), { width: 1.5, light: step / 30 })
      drawing.dot(cx + radius * 0.5, cy + radius * 0.3, { width: 9, light: 2 }).dot(cx - radius * 0.4, cy - radius * 0.5, { width: 6, light: 1 })
      drawing.rect(cx - radius * 1.1, cy - radius * 1.1, radius * 2.2, radius * 2.2, { width: 1, light: 0.4 })
      const vectors = context.params.get('vectors') === '1' ? drawing : null
      const sign = createSecureSign()
      const isSecure = context.params.get('secure') === '1'
      sign.draw(vectors, isSecure, layout, 0)
      return { grid: gridFromLines(REFERENCE_TEXT, metrics.cols, metrics.rows), vectors: sign.draw(vectors, isSecure, layout, LONG) }
    })
  },
}

export default scene
