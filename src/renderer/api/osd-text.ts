import { API_LIMITS } from '@shared/api'

/** Between two messages of programs: a bar still moves, and a screen reader is not flooded. */
const PAUSE = 0.1
const LOOK_AGAIN = 0.05

/** Takes two cells, or another font altogether. */
const WIDE = /[\p{Emoji_Presentation}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/gu
/** Moves the cursor, turns the direction round or takes no cell of its own. */
const INVISIBLE = /[\p{C}\p{M}]/gu

/** One line of letters that take one cell each. */
export const osdLine = (text: string): string => {
  const line = text.normalize('NFC').replace(/[\s\p{Z}]+/gu, ' ').replace(INVISIBLE, '').replace(WIDE, '?').trim()
  return [...line].slice(0, API_LIMITS.name).join('')
}

const osdValue = (value: number | string): number | string => {
  if (typeof value === 'string') return osdLine(value)
  return Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : 0
}

/** What programs write on the OSD: of many messages the last one is always seen. */
export interface OsdText {
  show(label: string, value: number | string): void
  /** Hands over what is waiting, once it may be seen. */
  look(t: number): void
  drop(): void
  nextChange(t: number): number
}

/** `offer` says whether there was room for it, see Osd.offer. */
export function createOsdText(offer: (label: string, value: number | string, t: number) => boolean): OsdText {
  let waiting: { readonly label: string; readonly value: number | string } | null = null
  let shownAt = Number.NEGATIVE_INFINITY

  return {
    show(label, value) {
      const line = osdLine(label)
      if (line !== '') waiting = { label: line, value: osdValue(value) }
    },
    look(t) {
      if (waiting === null || t < shownAt + PAUSE || !offer(waiting.label, waiting.value, t)) return
      waiting = null
      shownAt = t
    },
    drop() {
      waiting = null
    },
    nextChange: (t) => (waiting === null ? Number.POSITIVE_INFINITY : Math.max(t + LOOK_AGAIN, shownAt + PAUSE)),
  }
}
