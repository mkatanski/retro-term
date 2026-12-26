import { DEFAULT_SETTINGS, EFFECT_LEVELS, FONT_SIZES, PHOSPHOR_IDS, type Settings } from '@shared/settings'
import { nextView, type View } from '../app/view'
import type { CellGrid, CursorState } from '../contracts/cell-grid'
import { PLAIN_SCENE, UNTOUCHED, type RenderInput } from '../contracts/render'
import { STEADY_SIGNAL } from '../contracts/signal'
import { createRenderer } from '../gpu/renderer'
import { drawerFromParams, formFromParams } from './form'
import type { LabContext } from './lab-scene'

const NO_CURSOR: CursorState = { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 }
/** Enough for the afterglow to settle. */
const FRAMES = 40

/** Settings from the scene options: phosphor, effects, font, brightness, glow, interference, glass, burn. */
export function settingsFromParams(params: URLSearchParams): Settings {
  const unit = (name: string, fallback: number): number => {
    const value = params.get(name)
    return value === null || !Number.isFinite(Number(value)) ? fallback : Math.min(1, Math.max(0, Number(value)))
  }
  return {
    ...DEFAULT_SETTINGS,
    phosphor: PHOSPHOR_IDS.find((id) => id === params.get('phosphor')) ?? DEFAULT_SETTINGS.phosphor,
    effects: EFFECT_LEVELS.find((level) => level === params.get('effects')) ?? DEFAULT_SETTINGS.effects,
    fontSize: FONT_SIZES.find((size) => size === Number(params.get('font'))) ?? DEFAULT_SETTINGS.fontSize,
    brightness: unit('brightness', DEFAULT_SETTINGS.brightness),
    glow: unit('glow', DEFAULT_SETTINGS.glow),
    interference: unit('interference', DEFAULT_SETTINGS.interference),
    glass: unit('glass', DEFAULT_SETTINGS.glass),
    burnIn: unit('burn', DEFAULT_SETTINGS.burnIn),
  }
}

export type MonitorPicture = Partial<RenderInput> & { readonly grid: CellGrid }

/** Shows a picture on the complete monitor, through every real pass. */
export async function showMonitor(
  { canvas, width, height, dpr, params }: LabContext, settings: Settings, picture: (view: View) => MonitorPicture,
): Promise<void> {
  const view = nextView(null, { width, height }, dpr, settings.fontSize, formFromParams(params))
  const renderer = await createRenderer(canvas, view, { still: true })
  const shown = picture(view)
  for (let index = 0; index < FRAMES; index += 1) {
    renderer.draw({
      cursor: NO_CURSOR,
      settings,
      signal: STEADY_SIGNAL,
      leds: { power: 1, activity: 0, fault: 0, call: 0 },
      controls: UNTOUCHED,
      reducedMotion: false,
      ...PLAIN_SCENE,
      drawer: drawerFromParams(params),
      time: index / 60,
      ...shown,
    })
  }
}
