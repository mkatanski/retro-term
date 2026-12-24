/** A shell that ends this soon did not get to its prompt. */
const TOO_SOON_SECONDS = 2

const HINT = 'Press any key to close.'

/** A shell that failed at once must not take its error message with it (SHELL-06). */
export const afterExit = (exitCode: number, lifetime: number): 'close' | 'wait' =>
  exitCode !== 0 && lifetime < TOO_SOON_SECONDS ? 'wait' : 'close'

export const exitNotice = (shell: string, exitCode: number): string => `${shell} exited with code ${exitCode}. ${HINT}`

export function noShellNotice(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  // Electron puts its own words in front of what main has thrown.
  const reason = message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '').replace(/\.$/, '')
  return `No shell could be started: ${reason}. ${HINT}`
}
