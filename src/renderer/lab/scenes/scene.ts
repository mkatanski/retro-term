import type { Scene } from '@shared/api'
import { nextView } from '../../app/view'
import { PLAIN_SCENE, UNTOUCHED } from '../../contracts/render'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { createRenderer } from '../../gpu/renderer'
import { createStage, type Region } from '../../scene'
import { FRAMES_PER_SECOND } from '../../scene/motion'
import { DEMO_PAGES } from '../../scene/lab/demo-pages'
import { REFERENCE_TEXT, TUI_TEXT, gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

/**
 * Scenes of programs on the complete monitor, run frame by frame so that the afterglow is real.
 * Options: ?page= console (default: a game over the text of the terminal), shapes, widgets, tones;
 * ?seconds= how long it has been on (6.4), ?still=1 reduced motion, ?part=20,3,50,18 only this column, row, width and height
 * belong to the program, as in a pane of tmux (REMOTE-42), and those of settingsFromParams.
 */
function partOf(param: string | null): Region {
  const [left, top, cols, rows] = param?.split(',').map(Number) ?? []
  return left === undefined || top === undefined || cols === undefined || rows === undefined ? 'everywhere' : { left, top, right: left + cols, bottom: top + rows }
}

const scene: LabScene = {
  async render({ canvas, width, height, dpr, params }) {
    const settings = settingsFromParams(params)
    const view = nextView(null, { width, height }, dpr, settings.fontSize)
    const { metrics } = view
    const renderer = await createRenderer(canvas, view, { still: true })
    const still = params.get('still') === '1' || settings.effects === 'off'
    const seconds = Number(params.get('seconds') ?? '6.4')
    const frames = Math.round(Math.min(120, Math.max(0, Number.isFinite(seconds) ? seconds  : 6.4)) * FRAMES_PER_SECOND)
    const page = DEMO_PAGES[params.get('page') ?? 'console'] ?? DEMO_PAGES.console

    const stage = createStage()
    const part = partOf(params.get('part'))
    const show = (shown: Scene): void => { stage.show(shown.id, shown, 0) }
    page?.scenes.forEach(show)
    const under = gridFromLines([...REFERENCE_TEXT, '', ...TUI_TEXT], metrics.cols, metrics.rows)
    for (let index = 0; index <= frames; index += 1) {
      const time = index / FRAMES_PER_SECOND
      for (const update of page?.updatesAt(time, 1 / FRAMES_PER_SECOND) ?? []) {
        const problem = stage.update(update.id, update, time)
        if (problem !== null) throw new Error(problem)
      }
      const { grid, vectors } = stage.frame(time, under, { metrics, scale: view.layout.scale, still, tube: settings, regionOf: () => part })
      renderer.draw({
        ...PLAIN_SCENE,
        time,
        grid,
        vectors,
        cursor: { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 },
        settings,
        signal: STEADY_SIGNAL,
        leds: { power: 1, activity: 0, fault: 0, call: 0 },
        controls: UNTOUCHED,
        reducedMotion: still,
      })
      stage.painted()
    }
  },
}

export default scene
