import type { ChassisLayout } from '../chassis/layout'
import type { GridMetrics } from './render'
import type { ScreenImage } from './pictures'
import type { ChannelState, SignalState } from './signal'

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
}

/** `window.retroTermTest`: exists only when AppInfo.e2e is true. */
export interface RetroTermTestApi {
  stats(): TestStats
  /** Destroys the GPU device as a driver reset would. */
  loseGpuDevice(): void
  /** From now on the app behaves as if this many more seconds had passed with nothing happening: for burn-in and the radar. */
  passTime(seconds: number): void
}

declare global {
  interface Window {
    retroTermTest?: RetroTermTestApi
  }
}
