import type { ApiAnswer, ApiCall, ApiNotice, MonitorKey, ScenePlace } from '@shared/api'
import type { ChassisLayout } from '../chassis/layout'
import type { UnderlineStyle } from './cell-grid'
import type { GridMetrics } from './render'
import type { ScreenImage } from './pictures'
import type { ChannelState, SignalState } from './signal'

/** Cells of the screen; right and bottom are the first ones outside. */
interface CellFrame {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** What the tube shows. */
export type ScreenKind = 'boot' | 'terminal' | 'settings' | 'radar'

export interface TestStats {
  /** Frames submitted to the GPU since start. */
  readonly frames: number
  /** Failure glitches and bell flashes started since start. */
  readonly glitches: number
  readonly flashes: number
  /** Degaussings started since start. */
  readonly degausses: number
  /** Calls raised since start, in all channels. */
  readonly calls: number
  readonly channels: ChannelState
  /** Pictures on the screen right now. */
  readonly images: readonly Omit<ScreenImage, 'source'>[]
  readonly screen: ScreenKind
  /** AudioContexts created since start. */
  readonly audioContexts: number
  /** Milliseconds from a key event to the PTY write, most recent last, at most 200. */
  readonly inputLatency: readonly number[]
  /** Milliseconds from the arrival of PTY output to the frame that shows it, most recent last, at most 200. */
  readonly echoLatency: readonly number[]
  /** Of the terminal, whatever is on the screen. */
  readonly metrics: GridMetrics
  /** Of what is on the screen now. */
  readonly shownMetrics: GridMetrics
  readonly layout: ChassisLayout
  readonly curvature: number
  readonly sag: number
  readonly signal: SignalState
  /**
   * What programs show in the channel on the tube, in either place. `frame`: where that was as last drawn, which is the whole
   * screen or the part that the program has; null when it was not shown, since nobody could tell where its part is.
   */
  readonly scenes: readonly { readonly id: string; readonly place: ScenePlace; readonly elements: number; readonly frame: CellFrame | null }[]
  /** Values of the monitor that programs of this channel hold now. */
  readonly held: readonly MonitorKey[]
}

/** Cells side by side with the same line below them. */
export interface UnderlinedText {
  readonly row: number
  readonly col: number
  readonly text: string
  readonly style: UnderlineStyle
  /** 0xRRGGBB, null for the colour of the text. */
  readonly color: number | null
}

/** Programs without the socket: what main would pass on, straight to the page. */
export interface ProgramsTestApi {
  /** `client` is any number, `channel` the one that it runs in; without it the one on the tube. */
  request(client: number, call: ApiCall, channel?: number): ApiAnswer
  gone(client: number): void
  /** What clients were told, the last 200. */
  notices(): readonly ApiNotice[]
}

/** `window.retroTermTest`: exists only when AppInfo.e2e is true. */
export interface RetroTermTestApi {
  stats(): TestStats
  /** What is underlined in the terminal on the tube: the mirror has only the text. */
  underlined(): readonly UnderlinedText[]
  /** Destroys the GPU device as a driver reset would. */
  loseGpuDevice(): void
  /** From now on the app behaves as if this many more seconds had passed with nothing happening: for burn-in, the radar and channels that are closed. */
  passTime(seconds: number): void
  readonly programs: ProgramsTestApi
}

declare global {
  interface Window {
    retroTermTest?: RetroTermTestApi
  }
}
