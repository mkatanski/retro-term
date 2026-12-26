import type { Progress } from '../progress'

const WORDS: Readonly<Record<Progress['state'], string>> = { value: '', error: 'Error', unknown: 'Working', paused: 'Paused' }

function wordsFor({ state, value }: Progress): string {
  if (state === 'value') return `${value ?? 0}%`
  return value === null ? WORDS[state] : `${WORDS[state]} at ${value}%`
}

/** The line of light above the text again, for a screen reader (TERM-13). Call it for every frame. */
export function createProgressBar(element: HTMLElement): (progress: Progress | null) => void {
  let shown: Progress | null = null

  const say = (name: string, value: string | null): void => {
    if (value === null) element.removeAttribute(name)
    else element.setAttribute(name, value)
  }

  return (progress) => {
    if (progress === shown) return
    shown = progress
    // Without a value it is one of those bars that only say that something goes on.
    say('aria-valuenow', progress?.value == null ? null : String(progress.value))
    say('aria-valuetext', progress === null ? null : wordsFor(progress))
    element.hidden = progress === null
  }
}
