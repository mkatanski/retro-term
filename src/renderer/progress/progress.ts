export type ProgressState = 'value' | 'error' | 'unknown' | 'paused'

/** How far a program is with its work, as it says itself. */
export interface Progress {
  readonly state: ProgressState
  /** 0..100; null when the program has not said. */
  readonly value: number | null
}

const STATES: readonly (ProgressState | null)[] = [null, 'value', 'error', 'unknown', 'paused']
const REPORT = /^4;([0-4])(?:;(-?\d+)?)?;?$/
/** No honest report is longer. */
const LONGEST = 32

/** Whether the data of an OSC 9 is ConEmu's report of progress, be it damaged or not. */
export const isProgress = (data: string): boolean => data === '4' || data.startsWith('4;')

/** Null when the report is damaged. An error or a pause without a value is about the work as it was `before`. */
export function readProgress(data: string, before: Progress | null): { readonly progress: Progress | null } | null {
  const parts = data.length > LONGEST ? null : REPORT.exec(data)
  if (parts === null) return null
  const state = STATES[Number(parts[1])] ?? null
  if (state === null) return { progress: null }
  const value = parts[2] === undefined ? null : Math.min(100, Math.max(0, Number(parts[2])))
  switch (state) {
    case 'value': return { progress: { state, value: value ?? 0 } }
    case 'unknown': return { progress: { state, value: null } }
    case 'error':
    case 'paused': return { progress: { state, value: value ?? before?.value ?? null } }
  }
}

export const isSameProgress = (one: Progress | null, other: Progress | null): boolean =>
  one?.state === other?.state && one?.value === other?.value
