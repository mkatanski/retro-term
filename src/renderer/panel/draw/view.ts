import type { Settings } from '@shared/settings'
import type { Machine } from '../catalog/values'
import type { PanelState } from '../model/state'

/** Everything a picture of the screen depends on besides its size. */
export interface PanelView {
  readonly state: PanelState
  readonly machine: Machine
  /** The help line. */
  readonly status: string
  /** Load of the machine over the last minute, 0..1, oldest first, one value a second. */
  readonly load: readonly number[]
  /** Seconds on the app's clock. */
  readonly t: number
  /** Nothing moves: effects are off, or the user asked for less motion. */
  readonly still: boolean
}

/** Below or beyond these, dim text would be lost: everything is drawn in full light. */
export const isDimReadable = ({ effects, brightness, glow, interference }: Settings): boolean =>
  brightness >= 0.25 && (effects === 'off' || (glow <= 0.8 && interference <= 0.7))
