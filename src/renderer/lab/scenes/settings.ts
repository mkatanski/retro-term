import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { computeGridMetrics } from '../../gpu/text'
import { computeLayout } from '../../chassis/layout'
import { draw } from '../../panel/draw/draw'
import { labView } from '../../panel/lab-view'
import { panelFontSize } from '../../panel/panel-font-size'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

/**
 * The settings screen, drawn by the code the app uses. Options: `page`, `focus` (a row id or `dial`), `do` (events,
 * see panel/lab-view.ts), `at` (ms into the opening), `calling`, and those of the monitor scene.
 */
const scene: LabScene = {
  async render(context) {
    const { width, height, dpr, params } = context
    const shown: Settings = { ...DEFAULT_SETTINGS, ...settingsFromParams(params) }
    const { screen, scale } = computeLayout({ width, height })
    const fontSize = panelFontSize({ width, height }, dpr)
    const metrics = computeGridMetrics(screen, fontSize, dpr, scale)
    const picture = draw(labView(params, shown, metrics), metrics)
    // The tube shows the screen in the text size of the screen, whatever the terminal has.
    await showMonitor(context, { ...shown, fontSize }, () => ({ grid: picture.grid, vectors: picture.vectors }))
  },
}

export default scene
