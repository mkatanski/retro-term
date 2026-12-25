import { BUTTON_COUNT } from '@shared/buttons'
import type { ControlId } from '../contracts/render'
import { buttonRowId } from './catalog/rows'

const KEYS: readonly ControlId[] = ['key-1', 'key-2', 'key-3', 'key-4', 'key-5']
const TWINS: ReadonlyMap<string, ControlId> = new Map<string, ControlId>([
  ['brightness', 'knob-brightness'], ['glow', 'knob-glow'], ['interference', 'knob-interference'], ['phosphor', 'knob-phosphor'],
  ...KEYS.slice(0, BUTTON_COUNT).map((key, index): [string, ControlId] => [buttonRowId(index), key]),
])

/** The control on the chassis that sets the same thing as a row, or the key that a row programs. */
export const twinOf = (row: string | null): ControlId | null => (row === null ? null : TWINS.get(row) ?? null)
