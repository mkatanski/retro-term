import type { ScreenKind } from '../contracts/test-api'

/** What can cover the terminal. */
export type Cover = 'settings' | 'radar'

export interface ScreensOptions {
  /** False while there is no picture, once the monitor goes dark, and for the radar over what the user has to read. */
  readonly mayCover: (cover: Cover) => boolean
  /** Somebody wants to see something else than the boot sequence. It ends, and ready() follows. */
  readonly skipBoot: () => void
  readonly onChange: (shown: ScreenKind, previous: ScreenKind) => void
}

/**
 * What the tube shows. Exactly one screen has the keys and the mouse.
 *
 *     boot -> terminal <-> settings
 *                 ^  <-> radar <-^
 */
export interface Screens {
  readonly shown: ScreenKind
  /** The boot sequence is over. */
  ready(): void
  /** Instead of whatever covers the terminal now. */
  cover(cover: Cover): void
  /** Back to the terminal, if something covers it. */
  readonly uncover: () => void
  toggle(cover: Cover): void
}

export function createScreens({ mayCover, skipBoot, onChange }: ScreensOptions): Screens {
  let shown: ScreenKind = 'boot'
  /** Asked for while the boot sequence ran. */
  let wanted: Cover | null = null

  const go = (next: ScreenKind): void => {
    if (next === shown) return
    const previous = shown
    shown = next
    onChange(next, previous)
  }

  const uncover = (): void => {
    wanted = null
    if (shown !== 'boot') go('terminal')
  }

  const cover = (next: Cover): void => {
    if (!mayCover(next)) return
    if (shown !== 'boot') {
      go(next)
      return
    }
    wanted = next
    skipBoot()
  }

  return {
    get shown() {
      return shown
    },
    ready() {
      if (shown !== 'boot') return
      const next = wanted
      wanted = null
      go('terminal')
      if (next !== null) cover(next)
    },
    cover,
    uncover,
    toggle(next) {
      if (shown === next || wanted === next) uncover()
      else cover(next)
    },
  }
}
