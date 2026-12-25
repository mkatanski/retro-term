import type { Settings } from '@shared/settings'
import type { ControlId } from '../contracts/render'

const KNOBS: Readonly<Record<string, ControlId>> = { brightness: 'knob-brightness', glow: 'knob-glow', interference: 'knob-interference' }

/** The control on the chassis that sets the same thing as a row: its knob, or the key of the chosen phosphor. */
export function twinOf(row: string | null, settings: Settings): ControlId | null {
  if (row === 'phosphor') return `button-${settings.phosphor}`
  return row === null ? null : KNOBS[row] ?? null
}
