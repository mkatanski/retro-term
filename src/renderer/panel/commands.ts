import { COMMANDS, type CommandId } from '@shared/commands'

/**
 * Commands that go on working while the settings are open. The app carries them out, and closes the settings first
 * where the command needs the tube for itself. Those for a text nobody can see do nothing.
 */
export const worksWithSettingsOpen = (command: CommandId): boolean => COMMANDS[command].group !== 'EDIT'

/**
 * Commands that may act while a text is written. The others would close the settings to get at the terminal, and the
 * text would be lost by accident; whoever closes the settings themselves means to.
 */
export function worksWhileWriting(command: CommandId): boolean {
  if (command === 'channel-close') return true
  if (command === 'radar' || command === 'focus-controls' || command === 'palette' || command.startsWith('button-')) return false
  return worksWithSettingsOpen(command) && COMMANDS[command].group !== 'CHANNELS'
}
