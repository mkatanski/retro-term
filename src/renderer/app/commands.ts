import type { MenuCommand, RetroTermBridge } from '@shared/ipc'
import { DEFAULT_SETTINGS, EFFECT_LEVELS, type EffectLevel } from '@shared/settings'
import { encodePaste } from '../input'
import type { TerminalModes, TerminalSession } from '../terminal'
import type { SettingsStore } from './settings-store'
import { zoomStep } from './zoom'

export interface CommandTargets {
  readonly settings: Pick<SettingsStore, 'current' | 'set'>
  readonly session: Pick<TerminalSession, 'selectAll' | 'clear' | 'input'> & {
    readonly selection: Pick<TerminalSession['selection'], 'text'>
    readonly modes: Pick<TerminalModes, 'bracketedPaste'>
  }
  readonly clipboard: RetroTermBridge['clipboard']
  readonly dpr: () => number
  readonly focusControls: () => void
}

const nextLevel = (level: EffectLevel): EffectLevel =>
  EFFECT_LEVELS[(EFFECT_LEVELS.indexOf(level) + 1) % EFFECT_LEVELS.length] ?? DEFAULT_SETTINGS.effects

/** Carries out the commands of the application menu (APP-04). */
export function createCommands({ settings, session, clipboard, dpr, focusControls }: CommandTargets): (command: MenuCommand) => void {
  const report = (error: unknown): void => {
    console.warn('The clipboard could not be used', error)
  }

  const copy = (): void => {
    const text = session.selection.text()
    if (text !== '') clipboard.writeText(text).catch(report)
  }

  const paste = async (): Promise<void> => {
    const text = await clipboard.readText()
    if (text !== '') session.input(encodePaste(text, session.modes.bracketedPaste))
  }

  const zoom = (direction: 1 | -1): void => {
    settings.set({ fontSize: zoomStep(settings.current.fontSize, direction, dpr()) })
  }

  const actions: Readonly<Record<MenuCommand, () => void>> = {
    copy,
    paste: () => { paste().catch(report) },
    'select-all': () => { session.selectAll() },
    clear: () => { session.clear() },
    'zoom-in': () => { zoom(1) },
    'zoom-out': () => { zoom(-1) },
    'zoom-reset': () => { settings.set({ fontSize: DEFAULT_SETTINGS.fontSize }) },
    'cycle-effects': () => { settings.set({ effects: nextLevel(settings.current.effects) }) },
    'toggle-sound': () => { settings.set({ sound: !settings.current.sound }) },
    'toggle-boot-sequence': () => { settings.set({ bootSequence: !settings.current.bootSequence }) },
    'focus-controls': focusControls,
    'phosphor-color': () => { settings.set({ phosphor: 'color' }) },
    'phosphor-ice': () => { settings.set({ phosphor: 'ice' }) },
    'phosphor-green': () => { settings.set({ phosphor: 'green' }) },
    'phosphor-amber': () => { settings.set({ phosphor: 'amber' }) },
  }
  return (command) => { actions[command]() }
}
