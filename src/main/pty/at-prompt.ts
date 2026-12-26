import { localModes, runStty, type RunStty } from './stty'

/**
 * Whether the shell in a terminal waits at its prompt. There it reads single keys, and while it carries something out it
 * leaves whole lines to the terminal, also in a loop in which `ps` finds no program (SCRIPT-03). A shell without a line
 * editor, such as dash, or ksh as it comes, always reads lines, and is never known to wait. Nor is one of which nobody can tell.
 */
export function createPromptProbe(run: RunStty = runStty): (terminal: string) => Promise<boolean> {
  return (terminal) => run(terminal).then((output) => localModes(output).includes('-icanon'), () => false)
}
