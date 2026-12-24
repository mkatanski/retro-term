import { accessSync, constants, statSync } from 'node:fs'

/**
 * Electron refuses the lock for a single instance when another one runs, but also when it cannot write the lock.
 * Returns what to tell the user in the second case, null in the first.
 */
export function explainRefusedStart(userData: string): string | null {
  return isWritableFolder(userData)
    ? null
    : `Retro-Term cannot write to its settings folder:\n${userData}\n\nMake sure that the folder exists and belongs to you, then start Retro-Term again.`
}

function isWritableFolder(path: string): boolean {
  try {
    accessSync(path, constants.W_OK | constants.X_OK)
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}
