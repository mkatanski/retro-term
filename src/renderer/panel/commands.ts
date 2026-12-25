import { COMMANDS, type CommandId } from '@shared/commands'

/**
 * Commands that go on working while the settings are open. The app carries them out, and closes the settings first
 * where the command needs the tube for itself. Those for a text nobody can see do nothing.
 */
export const worksWithSettingsOpen = (command: CommandId): boolean => COMMANDS[command].group !== 'EDIT'
