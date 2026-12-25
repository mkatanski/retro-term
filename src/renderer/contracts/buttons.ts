import type { ClaimedKey } from '@shared/api'

/** What a programmable key of the chassis looks like now, and what it is called. */
export interface ButtonFace {
  /** For a screen reader: "New Channel", "Types git status", "Nothing". */
  readonly name: string
  /** At most LEGEND_LENGTH letters above it. */
  readonly legend: string
  /** Its lamp, 0..1. */
  readonly light: number
  /** For a key whose command is a switch: whether it is on. Null for every other. */
  readonly on: boolean | null
}

/** A key that belongs to a program of the channel shown: it does nothing else meanwhile. */
export interface KeyClaim extends ClaimedKey {
  press(): void
  release(): void
}
