const MOST_NAMES = 5

/** Tells what is lost, below the question whether to close Retro-Term. The names come cleaned. */
export function closeQuestion(jobs: readonly string[]): string {
  const programs = [...new Set(jobs)]
  if (programs.length === 1) return `${programs.join('')} is still running and ends with it.`
  const named = programs.length > MOST_NAMES ? [...programs.slice(0, MOST_NAMES - 1), `${programs.length - MOST_NAMES + 1} more`] : programs
  return `${named.slice(0, -1).join(', ')} and ${named.at(-1) ?? ''} are still running and end with it.`
}
