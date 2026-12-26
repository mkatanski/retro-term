import type { Buttons } from '@shared/buttons'
import { COMMAND_IDS, COMMANDS, type CommandId } from '@shared/commands'
import { ScriptError } from './script-error'

/**
 * A program in a channel could have another program, which macOS has been told to trust, do what it must not do itself:
 * type into other shells (SCRIPT-03, API-06).
 */
const TYPES = 'A script cannot type into a channel.'
/** Commands that no script gives: with these it could do what no program in a channel can do to the others. */
const REFUSED: Readonly<Partial<Record<CommandId, string>>> = {
  // From the clipboard any script can fetch it, and the text of a channel is nobody's business (SCRIPT-04).
  copy: 'A script cannot copy the text of a channel.',
  paste: TYPES,
  clear: 'A script cannot throw away the text of a channel.',
  'channel-close': 'Say which channel: close channel 2.',
  'secure-input': 'Only the user switches secure keyboard entry.',
  close: 'Only the user closes the window.',
}
const SHOWN_LENGTH = 40

const plain = (name: string): string => name.trim().toLowerCase()

/** The command with this name in the menu, or in COMMANDS. */
export function commandCalled(name: string, buttons: Buttons): CommandId {
  const wanted = plain(name)
  const id = COMMAND_IDS.find((other) => other === wanted || plain(COMMANDS[other].label) === wanted)
  if (id === undefined) throw new ScriptError('notFound', `There is no command called "${name.slice(0, SHOWN_LENGTH)}".`)
  // A key of the chassis does what the user has given it.
  const action = id.startsWith('button-') ? buttons[Number(id.slice('button-'.length)) - 1] : null
  const refusal = action != null && 'text' in action ? TYPES : REFUSED[action?.command ?? id]
  if (refusal !== undefined) throw new ScriptError('refused', refusal)
  return id
}
