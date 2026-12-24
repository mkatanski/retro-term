import type { Settings } from '@shared/settings'
import type { RoundRect } from '../chassis/layout'

export interface Page {
  readonly canvas: HTMLCanvasElement
  readonly input: HTMLTextAreaElement
  /** Transparent layer over the glass. */
  readonly surface: HTMLElement
  readonly mirror: HTMLElement
  readonly message: HTMLElement
  readonly setState: (state: string) => void
  setSettings(settings: Settings): void
  setOsd(text: string): void
  placeSurface(screen: RoundRect): void
  readonly focusInput: () => void
}

/** The parts of index.html: the DOM contract of the plan. */
export function findPage(document: Document): Page {
  const find = <Type extends HTMLElement>(testId: string, type: new () => Type): Type => {
    const element = document.querySelector(`[data-testid="${testId}"]`)
    if (!(element instanceof type)) throw new Error(`index.html has no ${testId}`)
    return element
  }
  const root = document.documentElement
  const input = find('terminal-input', HTMLTextAreaElement)
  const surface = find('screen', HTMLElement)
  const osd = find('osd', HTMLElement)

  return {
    canvas: find('crt', HTMLCanvasElement),
    input,
    surface,
    mirror: find('terminal-mirror', HTMLElement),
    message: find('message', HTMLElement),
    setState(state) {
      root.dataset.state = state
    },
    setSettings({ phosphor, effects }) {
      root.dataset.phosphor = phosphor
      root.dataset.effects = effects
    },
    setOsd(text) {
      if (osd.textContent !== text) osd.textContent = text
    },
    placeSurface({ x, y, width, height, radius }) {
      Object.assign(surface.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, borderRadius: `${radius}px` })
    },
    focusInput() {
      input.focus({ preventScroll: true })
    },
  }
}
