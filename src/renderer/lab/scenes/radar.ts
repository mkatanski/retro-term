import { nextView } from '../../app/view'
import { PLAIN_SCENE, UNTOUCHED } from '../../contracts/render'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { createRenderer } from '../../gpu/renderer'
import { panelFontSize } from '../../panel/panel-font-size'
import { FRAMES_PER_SECOND, STILL_SECONDS, createRadar } from '../../radar'
import { fakeProcesses } from '../../radar/lab/fake-processes'
import { computeLayout } from '../../chassis/layout'
import { formFromParams } from '../form'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

const number = (params: URLSearchParams, name: string, fallback: number): number => {
  const value = Number(params.get(name) ?? '')
  return params.get(name) !== null && Number.isFinite(value) ? value : fallback
}

/**
 * The process radar on the complete monitor, run frame by frame so that the afterglow is real.
 * Options: ?n= processes (260), ?seconds= how long it has been on (8.2), ?still=1 reduced motion, ?seed=, ?idle= seconds
 * nobody was there before, and those of settingsFromParams; the tube is P7 unless ?phosphor= says otherwise.
 */
const scene: LabScene = {
  async render({ canvas, width, height, dpr, params }) {
    const settings = settingsFromParams(new URLSearchParams({ phosphor: 'p7', ...Object.fromEntries(params) }))
    const window = { width, height }
    const form = formFromParams(params)
    const view = nextView(null, window, dpr, panelFontSize(computeLayout(window, form), dpr), form)
    const renderer = await createRenderer(canvas, view, { still: true })
    const still = params.get('still') === '1'
    const [count, seed] = [number(params, 'n', 260), number(params, 'seed', 7)]
    const frames = Math.round(Math.min(120, Math.max(0, number(params, 'seconds', 8.2))) * FRAMES_PER_SECOND)

    const radar = createRadar()
    radar.show(0, -number(params, 'idle', 300))
    for (let index = 0; index <= frames; index += 1) {
      const time = index / FRAMES_PER_SECOND
      if (index % (STILL_SECONDS * FRAMES_PER_SECOND) === 3) radar.update(time, fakeProcesses(count, seed, index / frames))
      const { grid, vectors } = radar.frame(time, { layout: view.layout, metrics: view.metrics, still, tube: settings })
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
      radar.painted()
    }
  },
}

export default scene
