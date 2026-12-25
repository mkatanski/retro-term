import type { Settings } from '@shared/settings'
import type { Channel } from '../channels'
import type { ControlId, GridMetrics, RenderInput } from '../contracts/render'
import type { ScreenKind } from '../contracts/test-api'
import type { SettingsPanel } from '../panel'
import type { TerminalSession } from '../terminal'
import type { RadarScreen } from './radar-screen'
import type { View } from './view'

/** What one screen puts on the tube at one moment. */
export interface ScreenPicture extends Pick<RenderInput, 'grid' | 'cursor' | 'vectors' | 'images'> {
  readonly fontSize: number
  readonly metrics: GridMetrics
  /** The control of the chassis that does what is chosen on the screen. */
  readonly highlighted: ControlId | null
  readonly animating: boolean
  /** When it will look different without anything happening; Infinity for never. */
  readonly next: number
  /** There is more to show that no event will announce. */
  readonly pending: boolean
  /** See FrameDemand.calm. */
  readonly calm: boolean
}

export interface ScreenPicturesOptions {
  /** Null once the boot sequence is over, or when there is none. */
  readonly bootSession: () => TerminalSession | null
  readonly channel: () => Pick<Channel, 'session' | 'images'>
  readonly panel: Pick<SettingsPanel, 'frame' | 'fontSize' | 'metrics' | 'isAnimating' | 'nextChange'>
  readonly radar: Pick<RadarScreen, 'frame' | 'nextChange'>
  readonly view: () => View
  readonly settings: () => Settings
  readonly reducedMotion: () => boolean
  /** When the user last did something. */
  readonly presentAt: () => number
}

const HIDDEN_CURSOR: RenderInput['cursor'] = { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 }
const NEVER = Number.POSITIVE_INFINITY
/** What the settings do on their own this long after the user was there needs no smooth motion. */
const ATTENTION_SECONDS = 1

/** What the tube shows, for each of its screens. */
export function createScreenPictures(options: ScreenPicturesOptions): (shown: ScreenKind, t: number) => ScreenPicture {
  const { bootSession, channel, panel, radar, view, settings, reducedMotion, presentAt } = options
  const isStill = (): boolean => settings().effects === 'off' || reducedMotion()

  const ofSession = (session: TerminalSession): ScreenPicture => {
    session.sync()
    const { metrics, fontSize } = view()
    return {
      grid: session.grid, cursor: session.cursor, vectors: null, images: [], fontSize, metrics, highlighted: null,
      animating: false, next: NEVER, pending: session.pending, calm: false,
    }
  }

  const terminal = (t: number): ScreenPicture => {
    const { session, images } = channel()
    const picture = ofSession(session)
    return {
      ...picture,
      images: images.visible(t, picture.metrics, isStill() || !settings().slowScan),
      animating: images.isAnimating(t),
    }
  }

  const pictures: Readonly<Record<ScreenKind, (t: number) => ScreenPicture>> = {
    boot: (t) => {
      const session = bootSession()
      return session === null ? terminal(t) : { ...ofSession(session), animating: true }
    },
    terminal,
    settings: (t) => ({
      ...panel.frame(t),
      images: [],
      fontSize: panel.fontSize,
      metrics: panel.metrics,
      animating: panel.isAnimating(t),
      next: panel.nextChange(t),
      pending: false,
      calm: t - presentAt() > ATTENTION_SECONDS,
    }),
    radar: (t) => {
      const { layout } = view()
      const { metrics, fontSize } = panel
      return {
        ...radar.frame(t, { layout, metrics, still: isStill(), tube: settings() }),
        cursor: HIDDEN_CURSOR, images: [], fontSize, metrics, highlighted: null,
        animating: false, next: radar.nextChange(t), pending: false, calm: true,
      }
    },
  }
  return (shown, t) => pictures[shown](t)
}
