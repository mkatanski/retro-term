/** After an order the arrows alone may repeat it for a while. */
const REPEAT_SECONDS = 1
/** Units that are remembered for a program that has not opened yet. */
const MOST_UNITS = 256

/** One thing that a user types or clicks. */
export interface Unit {
  /** `order`: it may be one to tmux, or the rest of one. */
  readonly kind: 'key' | 'order'
  /** An arrow that may repeat the order before it. */
  readonly isRepeat: boolean
  /** The last thing of an order that had its effect already: a button that comes up again. */
  readonly isRelease: boolean
  /** Nothing else is typed before it that belongs to the same order. */
  readonly isFirst: boolean
}

interface Reading {
  readonly kind: 'key' | 'order' | 'nothing'
  /** What comes next belongs to it: a prefix waits for its key as long as it takes, and a menu for a choice. */
  readonly opens?: boolean
  readonly isArrow?: boolean
  readonly isRelease?: boolean
}

const MOUSE = /<(\d+);\d+;\d+([Mm])$/
/** Without a button. */
const MOTION: ReadonlySet<number> = new Set([35, 39, 43, 47, 51, 55, 59, 63])

/** From left to right: the first form that fits. */
const FORMS: readonly (readonly [RegExp, (text: string) => Reading])[] = [
  [String.raw`\x1b\[<\d+;\d+;\d+[Mm]`, (text: string): Reading => {
    const [, button = '', way] = MOUSE.exec(text) ?? []
    const code = Number(button)
    if (MOTION.has(code)) return { kind: 'nothing' }
    // The right button opens menus. The left one has done all it does when it goes down.
    return { kind: 'order', opens: way === 'M' && code < 32 && (code & 3) === 2, isRelease: way === 'm' && code < 32 && (code & 3) === 0 }
  }] as const,
  // What a terminal reports by itself: who it is, its modes and colours, whether the window has the keyboard, and where a paste begins and ends.
  [String.raw`\x1b\[20[01]~|\x1b\[[?>=][\d;]*(?:c|u|\$y)|\x1b\[[IO]|\x1b[\]P_][^\x07\x1b]*(?:\x07|\x1b\\)`, (): Reading => ({ kind: 'nothing' })] as const,
  [String.raw`\x1b[[O][A-D]`, (): Reading => ({ kind: 'key', isArrow: true })] as const,
  [String.raw`\x1b\[[0-?]*[ -/]*[@-~]|\x1bO[^\x1b]|\x1b[^\x1b[\]P_O]|\x1b`, (): Reading => ({ kind: 'order', opens: true })] as const,
  [String.raw`[\r\t\x7f]|[^\x00-\x1f\x7f-\x9f]`, (): Reading => ({ kind: 'key' })] as const,
  [String.raw`[^]`, (): Reading => ({ kind: 'order', opens: true })] as const,
].map(([form, read]) => [new RegExp(form, 'uy'), read] as const)

/** Takes what is typed apart. `sdk/retro-term.mjs` does the same with what has reached a program; a test keeps the two in step. */
export function readingsOf(data: string): readonly Reading[] {
  const readings: Reading[] = []
  let at = 0
  while (at < data.length) {
    for (const [form, read] of FORMS) {
      form.lastIndex = at
      const [found] = form.exec(data) ?? []
      if (found === undefined) continue
      readings.push(read(found))
      at += found.length
      break
    }
  }
  return readings
}

/** Looks at the hands of the user: after an order to tmux another pane, a menu or a popup may get what is typed (REMOTE-43). */
export class HandWatch {
  readonly #now: () => number
  /** The last order may wait for more. */
  isOpen = false
  #isOrdering = false
  #lastOrderAt = Number.NEGATIVE_INFINITY
  /** When the last order was given; seconds, never at first. */
  orderedAt = Number.NEGATIVE_INFINITY
  /** When anything was typed. */
  typedAt = Number.NEGATIVE_INFINITY
  /** So many units there have been, and the last of them. */
  count = 0
  #units: readonly { readonly unit: Unit; readonly at: number }[] = []

  constructor(now: () => number) {
    this.#now = now
  }

  /** Gives what it was, for those who want to know who has got it. */
  typed(data: string): readonly Unit[] {
    if (data === '') return []
    const now = this.#now()
    const units: Unit[] = []
    // Of a long text only that there was one is of interest here, but all of it is counted.
    for (const { kind, opens = false, isArrow = false, isRelease = false } of readingsOf(data)) {
      if (kind === 'nothing') continue
      const isOrder = kind === 'order' || this.isOpen
      const isRepeat = !isOrder && isArrow && now - this.#lastOrderAt < REPEAT_SECONDS
      units.push({ kind: isOrder ? 'order' : 'key', isRepeat, isRelease, isFirst: isOrder && !this.#isOrdering })
      if (isOrder || isRepeat) this.#lastOrderAt = now
      if (isOrder && !isRelease) this.orderedAt = now
      this.isOpen = opens
      this.#isOrdering = opens
    }
    this.typedAt = now
    this.count += units.length
    this.#units = [...this.#units, ...units.slice(-MOST_UNITS).map((unit) => ({ unit, at: now }))].slice(-MOST_UNITS)
    return units
  }

  /** What was typed since there were `count` units; null when that is too much to remember. */
  since(count: number): readonly { readonly unit: Unit; readonly at: number }[] | null {
    const missing = this.count - count
    if (missing > this.#units.length) return null
    return missing === 0 ? [] : this.#units.slice(-missing)
  }
}
