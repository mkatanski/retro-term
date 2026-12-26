import { resolveShortcuts, type ShortcutOverrides } from '@shared/commands'

/** Long enough to read it and to press the keys; the channel waits a little longer (CHAN-09). */
export const CLOSED_NOTICE_SECONDS = 5

/** What the monitor says when a channel was closed that can still come back. It also names the one that is shown now. */
export function closedNotice(shown: number, closed: number, overrides: ShortcutOverrides): string {
  const shortcut = resolveShortcuts(overrides)['channel-undo-close']
  return `CHANNEL ${shown} - ${shortcut === null ? `CHANNEL ${closed} CAN COME BACK` : `${shortcut.toUpperCase()} REOPENS ${closed}`}`
}
