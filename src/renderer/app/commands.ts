import { COMMANDS } from '@shared/commands'
import type { MenuCommand, RetroTermBridge } from '@shared/ipc'
import { DEFAULT_SETTINGS, EFFECT_LEVELS, type EffectLevel } from '@shared/settings'
import { encodePaste } from '../input'
import { worksWithSettingsOpen } from '../panel'
import type { TerminalModes, TerminalSession } from '../terminal'
import type { PastedInto, PasteGuard } from './paste-guard'
import type { Screens } from './screens'
import type { SettingsStore } from './settings-store'
import type { Tuner } from './tuner'
import { zoomStep } from './zoom'

type CommandedTerminal = Pick<TerminalSession, 'selectAll' | 'clear' | 'input'> & {
  selectOutput(): void
  readonly selection: Pick<TerminalSession['selection'], 'take'>
  readonly modes: Pick<TerminalModes, 'bracketedPaste'>
}

export interface CommandTargets {
  readonly settings: Pick<SettingsStore, 'current' | 'set'>
  /** Of the channel shown. */
  readonly terminal: () => CommandedTerminal
  readonly tuner: Tuner
  readonly screens: Pick<Screens, 'shown' | 'toggle' | 'uncover'>
  readonly clipboard: RetroTermBridge['clipboard']
  /** The shell that a paste ends up in, whatever takes the text first; null while a field of the monitor has the keyboard. */
  readonly pastesInto: () => PastedInto | null
  /** False while the user has to be asked first (INPUT-14). */
  readonly mayPaste: PasteGuard
  readonly dpr: () => number
  readonly degauss: () => void
  readonly focusControls: () => void
  readonly find: { readonly open: () => void; readonly step: (direction: 1 | -1) => void }
  /** Copy mode begins, or ends (SEL-01). */
  readonly toggleCopyMode: () => void
  /** The list of everything that can be done comes, or goes (PAL-01). */
  readonly togglePalette: () => void
  /** Secure keyboard entry by hand (SEC-03). */
  readonly toggleSecureInput: () => void
  /** From a program on another machine that has it (REMOTE-16). */
  readonly takeBack: () => void
  /** To the prompt before or after the one in view. */
  readonly jumpToPrompt: (direction: 1 | -1) => void
  /** A programmable key of the chassis, 1..BUTTON_COUNT, pressed from the keyboard. */
  readonly pressButton: (button: number) => void
  /** The key that gave the command is held down. */
  readonly isRepeating: () => boolean
}

const nextLevel = (level: EffectLevel): EffectLevel =>
  EFFECT_LEVELS[(EFFECT_LEVELS.indexOf(level) + 1) % EFFECT_LEVELS.length] ?? DEFAULT_SETTINGS.effects

/** Whoever holds these down wants more of them. Any other would flicker, or close one channel after the other. */
const REPEATABLE: ReadonlySet<MenuCommand> = new Set(['paste', 'zoom-in', 'zoom-out', 'channel-next', 'channel-previous', 'find-next', 'find-previous', 'prompt-previous', 'prompt-next'])

/** Commands about the tube itself, which the radar can stay on the screen for. */
const isForTube = (command: MenuCommand): boolean => {
  const { group } = COMMANDS[command]
  return command !== 'focus-controls' && command !== 'palette' && (group === 'MONITOR' || group === 'VIEW')
}

/** They would do something to a terminal that the user cannot see. */
const actsBlindly = (command: MenuCommand): boolean => COMMANDS[command].group === 'EDIT' || command === 'channel-close'

/** A key of the chassis says what it does, and whoever presses it wants that; a shortcut is pressed out of habit. */
export type CommandSource = 'menu' | 'key'

/** Carries out the commands of the menu and its shortcuts (APP-04), whatever is on the screen. */
export function createCommands(targets: CommandTargets): (command: MenuCommand, from?: CommandSource) => void {
  const { settings, terminal, tuner, screens, clipboard, pastesInto, mayPaste, dpr, degauss, focusControls, find, toggleCopyMode, togglePalette, toggleSecureInput, takeBack, jumpToPrompt, pressButton, isRepeating } = targets
  const report = (error: unknown): void => {
    console.warn('The clipboard could not be used', error)
  }

  const copy = (): void => {
    const text = terminal().selection.take()
    if (text !== '') clipboard.writeText(text).catch(report)
  }

  /** Into the terminal that was shown when it was asked for, even if another one is by the time the text is there. */
  const paste = async (): Promise<void> => {
    const target = terminal()
    const shell = pastesInto()
    const isHeld = isRepeating()
    const text = await clipboard.readText()
    if (text !== '' && mayPaste(text, shell, isHeld)) target.input(encodePaste(text, target.modes.bracketedPaste))
  }

  const zoom = (direction: 1 | -1): void => {
    settings.set({ fontSize: zoomStep(settings.current.fontSize, direction, dpr()) })
  }

  const actions: Readonly<Record<MenuCommand, () => void>> = {
    copy,
    paste: () => { paste().catch(report) },
    'select-all': () => { terminal().selectAll() },
    clear: () => { terminal().clear() },
    find: find.open,
    // Up the scrollback, to what is older: that is where the search goes on.
    'find-next': () => { find.step(-1) },
    'find-previous': () => { find.step(1) },
    'copy-mode': toggleCopyMode,
    'select-output': () => { terminal().selectOutput() },
    'prompt-previous': () => { jumpToPrompt(-1) },
    'prompt-next': () => { jumpToPrompt(1) },
    'zoom-in': () => { zoom(1) },
    'zoom-out': () => { zoom(-1) },
    'zoom-reset': () => { settings.set({ fontSize: DEFAULT_SETTINGS.fontSize }) },
    'cycle-effects': () => { settings.set({ effects: nextLevel(settings.current.effects) }) },
    'toggle-sound': () => { settings.set({ sound: !settings.current.sound }) },
    'toggle-boot-sequence': () => { settings.set({ bootSequence: !settings.current.bootSequence }) },
    'toggle-compact': () => { settings.set({ compact: !settings.current.compact }) },
    'focus-controls': focusControls,
    palette: togglePalette,
    'secure-input': toggleSecureInput,
    'take-back': takeBack,
    'phosphor-color': () => { settings.set({ phosphor: 'color' }) },
    'phosphor-ice': () => { settings.set({ phosphor: 'ice' }) },
    'phosphor-green': () => { settings.set({ phosphor: 'green' }) },
    'phosphor-amber': () => { settings.set({ phosphor: 'amber' }) },
    'phosphor-p7': () => { settings.set({ phosphor: 'p7' }) },
    'channel-new': () => { tuner.openNew() },
    'channel-close': tuner.close,
    'channel-undo-close': tuner.undoClose,
    'channel-next': () => { tuner.step(1) },
    'channel-previous': () => { tuner.step(-1) },
    'channel-calling': tuner.answer,
    'channel-1': () => { tuner.show(1) },
    'channel-2': () => { tuner.show(2) },
    'channel-3': () => { tuner.show(3) },
    'channel-4': () => { tuner.show(4) },
    'channel-5': () => { tuner.show(5) },
    'channel-6': () => { tuner.show(6) },
    'channel-7': () => { tuner.show(7) },
    'channel-8': () => { tuner.show(8) },
    settings: () => { screens.toggle('settings') },
    degauss,
    radar: () => { screens.toggle('radar') },
    'button-1': () => { pressButton(1) },
    'button-2': () => { pressButton(2) },
    'button-3': () => { pressButton(3) },
    'button-4': () => { pressButton(4) },
    'button-5': () => { pressButton(5) },
  }

  /** Clears the way for a command. False when it means nothing now. */
  const makeWay = (command: MenuCommand, from: CommandSource): boolean => {
    switch (screens.shown) {
      case 'settings':
        if (!worksWithSettingsOpen(command)) return false
        if (command === 'focus-controls' || command === 'palette' || command === 'channel-close') screens.uncover()
        // It closes what is in front. The shell behind it lives on.
        return command !== 'channel-close'
      case 'radar':
        if (isForTube(command)) return true
        screens.uncover()
        // It has only woken the monitor (RADAR-03).
        return from === 'key' || !actsBlindly(command)
      case 'boot':
      case 'terminal':
        return true
    }
  }

  return (command, from = 'menu') => {
    if (isRepeating() && !REPEATABLE.has(command)) return
    if (makeWay(command, from)) actions[command]()
  }
}
