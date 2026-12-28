import type { Settings } from '@shared/settings'
import type { RoundRect } from '../chassis/layout'
import type { ScreenKind } from '../contracts/test-api'
import type { LineElements } from '../find'
import type { PaletteElements } from '../palette'
import type { Progress } from '../progress'
import type { QuestionElements } from '../remote'
import { createProgressBar } from './progress-bar'

export interface Page {
  readonly canvas: HTMLCanvasElement
  readonly input: HTMLTextAreaElement
  /** Transparent layer over the glass. */
  readonly surface: HTMLElement
  readonly mirror: HTMLElement
  /** A screen reader reads out what is put here. */
  readonly announcer: HTMLElement
  readonly find: LineElements
  readonly palette: PaletteElements
  /** Somebody asks for the monitor (REMOTE-18). */
  readonly question: QuestionElements
  readonly message: HTMLElement
  /** What the radar shows, in words. It has the focus meanwhile, so that no input method takes the key that ends it. */
  readonly radar: HTMLElement
  readonly setState: (state: string) => void
  /** The terminal can only be reached while it is shown. */
  setScreen(screen: ScreenKind): void
  /** Nothing can give the keyboard to the shell while the find line, copy mode or the palette has it. */
  setBusy(isBusy: boolean): void
  readonly setChannel: (number: number) => void
  readonly setTitle: (title: string) => void
  setSettings(settings: Settings): void
  setOsd(text: string): void
  setRadar(text: string): void
  /** For every frame; null for none. */
  readonly setProgress: (progress: Progress | null) => void
  /** '' while secure keyboard entry is off (SEC-02). */
  readonly setSecureInput: (text: string) => void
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
  const mirror = find('terminal-mirror', HTMLElement)
  const osd = find('osd', HTMLElement)
  const radar = find('radar', HTMLElement)
  const secureInput = find('secure-input', HTMLElement)
  /** Writes only on change: these run every frame. */
  const say = (element: HTMLElement, text: string): void => {
    if (element.textContent !== text) element.textContent = text
  }

  return {
    canvas: find('crt', HTMLCanvasElement),
    input,
    surface,
    mirror,
    announcer: find('announcer', HTMLElement),
    find: {
      line: find('find-line', HTMLElement), input: find('find', HTMLInputElement), count: find('find-count', HTMLElement),
      copy: { keys: find('copy-mode', HTMLElement), status: find('copy-line', HTMLElement) },
    },
    palette: {
      line: find('palette', HTMLElement), input: find('palette-field', HTMLInputElement), list: find('palette-list', HTMLElement), count: find('palette-count', HTMLElement),
    },
    question: {
      dialog: find('question', HTMLElement), text: find('question-text', HTMLElement),
      answers: { once: find('question-once', HTMLButtonElement), always: find('question-always', HTMLButtonElement), no: find('question-no', HTMLButtonElement) },
    },
    message: find('message', HTMLElement),
    radar,
    setState(state) {
      root.dataset.state = state
    },
    setScreen(screen) {
      root.dataset.screen = screen
      const isCovered = screen === 'settings' || screen === 'radar'
      input.inert = isCovered
      mirror.inert = isCovered
    },
    setBusy(isBusy) {
      input.inert = isBusy
    },
    setChannel(number) {
      root.dataset.channel = String(number)
    },
    setTitle(title) {
      document.title = title
    },
    setSettings({ phosphor, effects }) {
      root.dataset.phosphor = phosphor
      root.dataset.effects = effects
    },
    setOsd: (text) => { say(osd, text) },
    setRadar: (text) => { say(radar, text) },
    setProgress: createProgressBar(find('progress', HTMLElement)),
    setSecureInput: (text) => { say(secureInput, text) },
    placeSurface({ x, y, width, height, radius }) {
      Object.assign(surface.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, borderRadius: `${radius}px` })
    },
    focusInput() {
      input.focus({ preventScroll: true })
    },
  }
}
