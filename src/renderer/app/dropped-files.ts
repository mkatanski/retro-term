import { encodePaste, quotePath } from '../input'
import type { TerminalSession } from '../terminal'

/** Types the paths of dropped files for a shell (INPUT-12). False when at least one had to be left out. */
export function typePaths(paths: readonly string[], shell: string, session: Pick<TerminalSession, 'input' | 'modes'>): boolean {
  const words = paths.map((path) => (path === '' ? null : quotePath(path, shell))).filter((word) => word !== null)
  const typed = encodePaste(words.map((word) => `${word} `).join(''), session.modes.bracketedPaste)
  if (typed !== '') session.input(typed)
  return words.length === paths.length
}
