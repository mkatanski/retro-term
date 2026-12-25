import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import type { CursorState } from '../../contracts/cell-grid'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { coilField } from '../../gpu/crt/lab/coil'
import { createContactSheet } from '../../gpu/crt/lab/contact-sheet'
import { createTubeLab } from '../../gpu/crt/lab/tube-lab'
import { gridFromLines, paintAnsiRows, REFERENCE_TEXT, TUI_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

const FRAME = 1 / 60
const COLUMNS = 3
/** Seconds after the coil was switched on; the first one is just before that. */
const MOMENTS = [-FRAME, FRAME, 0.07, 0.14, 0.25, 0.4, 0.6, 0.9, 1.3]
/** By then the longest afterglow of the first picture has gone. */
const START = 5
const CURSOR: CursorState = { col: 0, row: 12, visible: true, style: 'block', blink: false, focused: true, movedAt: 0 }

/**
 * TUBE-03: a degaussing at nine moments, on the complete monitor. The picture stood there for 20 minutes before, so the
 * first field shows its ghost under other text and the later ones must not.
 * Options: those of the `monitor` scene, ?text=tui, ?motion=reduced, ?at=0.02,0.1 (other moments), ?part=x,y,width,height
 * (0..1 of the glass) to look closer.
 */
const scene: LabScene = {
  async render({ width, height, dpr, params }) {
    const settings = settingsFromParams(params)
    const reducedMotion = params.get('motion') === 'reduced'
    const moments = params.get('at')?.split(',').map(Number) ?? MOMENTS
    const columns = Math.min(COLUMNS, moments.length)
    const sheet = createContactSheet(columns, Math.ceil(moments.length / columns), width, height, dpr)

    const lab = await createTubeLab(settings, { still: false, reducedMotion })
    const { cols, rows } = lab.metrics
    const after = gridFromLines(params.get('text') === 'tui' ? TUI_TEXT : REFERENCE_TEXT, cols, rows)
    if (params.get('phosphor') === 'color') paintAnsiRows(after, 13, ANSI_PALETTE)
    const [x = -0.03, y = -0.05, w = 1.06, h = 1.1] = params.get('part')?.split(',').map(Number) ?? []
    const part = lab.part(x, y, w, h)

    lab.draw(0, gridFromLines(TUI_TEXT, cols, rows), { cursor: CURSOR })
    lab.age(1200)
    for (let time = 1; time < START - FRAME / 2; time += FRAME) lab.draw(time, after, { cursor: CURSOR })
    let next = 0
    for (let frame = -1; next < moments.length; frame += 1) {
      const age = frame * FRAME
      const signal = { ...STEADY_SIGNAL, degauss: coilField(age, reducedMotion || settings.effects === 'off'), degaussAge: Math.max(0, age) }
      lab.draw(START + age, after, { cursor: CURSOR, signal })
      while (next < moments.length && age >= (moments[next] ?? 0) - FRAME / 2) {
        sheet.add(lab.canvas, part, age < 0 ? 'before' : `${Math.round(age * 1000)} ms`)
        next += 1
      }
    }
  },
}

export default scene
