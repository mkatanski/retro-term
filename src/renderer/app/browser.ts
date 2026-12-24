import type { LoopClock } from './frame-loop'

/** The browser's timers on the clock that everything in the app runs on. */
export function createBrowserClock(window: Window): LoopClock {
  return {
    now: () => window.performance.now() / 1000,
    requestFrame: (run) => {
      const id = window.requestAnimationFrame(run)
      return () => { window.cancelAnimationFrame(id) }
    },
    later: (run, seconds) => {
      const id = window.setTimeout(run, seconds * 1000)
      return () => { window.clearTimeout(id) }
    },
  }
}

/** The answer to a media query, always up to date. */
export function watchMedia(window: Window, query: string, onChange: () => void): { readonly matches: boolean } {
  const list = window.matchMedia(query)
  list.addEventListener('change', onChange)
  return list
}

/** Calls back when the window moves to a display with another pixel ratio. A query can only name one, so it is renewed. */
export function watchPixelRatio(window: Window, onChange: () => void): void {
  const watch = (): void => {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
      watch()
      onChange()
    }, { once: true })
  }
  watch()
}
