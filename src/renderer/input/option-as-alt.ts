import type { OptionAsAlt } from '@shared/settings'

const SIDES: Readonly<Record<string, OptionAsAlt>> = { AltLeft: 'left', AltRight: 'right' }

/** Follows the two Option keys, of which the user may have made one or both an Alt (INPUT-21). */
export interface OptionKeys {
  /** Call for every key that goes down or up. */
  follow(event: Pick<KeyboardEvent, 'type' | 'code' | 'altKey'>): void
  /** An Option key that is Alt is held: what is typed now is ESC and the letter on the key itself. */
  readonly isAlt: boolean
  /** The keyboard goes to somebody else, who will hear of the releases. */
  letGo(): void
}

export function createOptionKeys(chosen: () => OptionAsAlt): OptionKeys {
  const held = new Set<OptionAsAlt>()
  return {
    follow({ type, code, altKey }) {
      // It may have gone up where nobody saw it.
      if (!altKey) held.clear()
      const side = SIDES[code]
      if (side === undefined) return
      if (type === 'keydown') held.add(side)
      else held.delete(side)
    },
    get isAlt() {
      const alt = chosen()
      return held.has(alt) || (alt === 'both' && held.size > 0)
    },
    letGo: () => { held.clear() },
  }
}
