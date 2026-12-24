import type { ChassisLayout } from '../chassis/layout'
import type { GridMetrics } from './render'
import type { SignalState } from './signal'

export interface TestStats {
  /** Frames submitted to the GPU since start. */
  readonly frames: number
  /** Failure glitches and bell flashes started since start. */
  readonly glitches: number
  readonly flashes: number
  /** AudioContexts created since start. */
  readonly audioContexts: number
  /** Milliseconds from a key event to the PTY write, most recent last, at most 200. */
  readonly inputLatency: readonly number[]
  /** Milliseconds from the arrival of PTY output to the frame that shows it, most recent last, at most 200. */
  readonly echoLatency: readonly number[]
  readonly metrics: GridMetrics
  readonly layout: ChassisLayout
  readonly curvature: number
  readonly signal: SignalState
}

/** `window.retroTermTest`: exists only when AppInfo.e2e is true. */
export interface RetroTermTestApi {
  stats(): TestStats
  /** Destroys the GPU device as a driver reset would. */
  loseGpuDevice(): void
}

declare global {
  interface Window {
    retroTermTest?: RetroTermTestApi
  }
}
