const MAX_BYTES = 1024 * 1024
const MAX_LENGTH = Math.ceil(MAX_BYTES / 3) * 4

/** There are twelve letters and digits to choose from, and no reason to name one twice. */
const MAX_TARGET_LENGTH = 16
/** Clipboard, primary and "the selection": macOS has one for all of them. */
const KNOWN_TARGET = /[cpqs]/

/**
 * The text of an OSC 52 sequence, still encoded, or null when it is not one that sets the clipboard. A program that
 * asks what is on it is never answered, and one that sends nothing does not empty it (CLIP-01).
 */
export function parseClipboardRequest(data: string): string | null {
  // A program may send megabytes here, so no more than a target can have is looked at (NFR-09).
  const at = data.slice(0, MAX_TARGET_LENGTH + 1).indexOf(';')
  if (at < 0 || (at > 0 && !KNOWN_TARGET.test(data.slice(0, at)))) return null
  const text = data.slice(at + 1)
  return text === '' || text === '?' || text.length > MAX_LENGTH ? null : text
}

/** Null when it is no text, or none at all: one blank is enough for that. */
export function decodeClipboard(data: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
    return bytes.length === 0 || bytes.length > MAX_BYTES ? null : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}
