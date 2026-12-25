/**
 * Knows which key events only come from a key that is still held down. macOS says nothing when a key is let go
 * while Cmd is down, so only the next fresh press can be relied on.
 */
export interface HeldKeys {
  /** For every keydown, before anything else sees it. False: it means nothing any more. */
  pressed(event: Pick<KeyboardEvent, 'repeat'>): boolean
  released(): void
  /** What is held down now has done its work: it means nothing until it is pressed anew. */
  drop(): void
  /** The key held down now is repeating. */
  readonly isRepeating: boolean
}

export function createHeldKeys(): HeldKeys {
  let isDropped = false
  let isRepeating = false

  return {
    pressed({ repeat }) {
      isRepeating = repeat
      if (!repeat) isDropped = false
      return !isDropped
    },
    released() {
      isRepeating = false
    },
    drop() {
      isDropped = true
    },
    get isRepeating() {
      return isRepeating
    },
  }
}
