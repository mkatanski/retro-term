import { legendOf, nameOf } from '@shared/button-legend'
import type { ButtonAction, ButtonCommand } from '@shared/buttons'
import { isMenuCommand, type CommandId, type MenuCommand } from '@shared/commands'
import { WINDOW_COMMANDS, type WindowCommand } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { ButtonFace, KeyClaim } from '../contracts/buttons'
import type { ScreenKind } from '../contracts/test-api'

/** How long a key that was pressed with its shortcut stays down and lit. */
const STRIKE_SECONDS = 0.14

export interface ButtonBoardOptions {
  readonly now: () => number
  readonly settings: () => Settings
  readonly shown: () => ScreenKind
  /** The window has a space of macOS to itself. */
  readonly isFullScreen: () => boolean
  /** Secure keyboard entry is on by hand (SEC-03). */
  readonly isSecureByHand: () => boolean
  readonly find: { readonly mode: 'field' | 'copy' | null; readonly close: () => void }
  readonly palette: { readonly isOpen: boolean }
  readonly command: (command: MenuCommand) => void
  readonly windowCommand: (command: WindowCommand) => void
  /** Into the shell of the channel shown, as if it had been typed. */
  readonly type: (text: string) => void
  readonly onChange: () => void
}

/** What the five programmable keys do and how they look (CTRL-09), whoever presses them. */
export interface ButtonBoard {
  /** Left to right. */
  faces(t: number): readonly ButtonFace[]
  /** Index of the key that its shortcut holds down for a moment, or -1. */
  struck(t: number): number
  /** Nothing would come of pressing this key, 1..BUTTON_COUNT. */
  readonly isIdle: (number: number) => boolean
  /** When a key comes up again by itself. */
  nextChange(t: number): number
  /** With the mouse, 1..BUTTON_COUNT. */
  readonly press: (number: number) => void
  /** `clicked` is false when the pointer had left the key: then its own job is not done. */
  readonly release: (number: number, clicked: boolean) => void
  /** With its shortcut: down and up at once. */
  readonly strike: (number: number) => void
  /** Keys that belong to a program of the channel shown, by number; an empty map gives all of them back. */
  setClaims(claims: ReadonlyMap<number, KeyClaim>): void
  /** Keys with which the user answers the monitor; they go before those of programs. */
  readonly setQuestion: (keys: ReadonlyMap<number, KeyClaim>) => void
}

export function createButtonBoard(options: ButtonBoardOptions): ButtonBoard {
  const { now, settings, shown, isFullScreen, isSecureByHand, find, palette, onChange } = options
  let programs: ReadonlyMap<number, KeyClaim> = new Map()
  let question: ReadonlyMap<number, KeyClaim> = new Map()
  const claimOf = (number: number): KeyClaim | null => question.get(number) ?? programs.get(number) ?? null
  /** Pressed with the mouse, and the program that has to hear of its release, whoever owns the key by then. */
  let held: { readonly number: number; readonly claim: KeyClaim | null } | null = null
  let strike: { readonly number: number; readonly until: number } | null = null

  const switches: Partial<Record<ButtonCommand, () => boolean>> = {
    settings: () => shown() === 'settings',
    radar: () => shown() === 'radar',
    find: () => find.mode === 'field',
    'copy-mode': () => find.mode === 'copy',
    palette: () => palette.isOpen,
    'toggle-sound': () => settings().sound,
    'toggle-boot-sequence': () => settings().bootSequence,
    'toggle-compact': () => settings().compact,
    'full-screen': isFullScreen,
    'secure-input': isSecureByHand,
    'phosphor-color': () => settings().phosphor === 'color',
    'phosphor-ice': () => settings().phosphor === 'ice',
    'phosphor-green': () => settings().phosphor === 'green',
    'phosphor-amber': () => settings().phosphor === 'amber',
    'phosphor-p7': () => settings().phosphor === 'p7',
  }
  const actionOf = (number: number): ButtonAction => settings().buttons[number - 1] ?? null

  const run = (command: CommandId): void => {
    const forMain = WINDOW_COMMANDS.find((name) => name === command)
    // For the menu it means the line once more; a key that is lit goes out.
    if (command === 'find' && find.mode === 'field') find.close()
    else if (isMenuCommand(command)) options.command(command)
    else if (forMain !== undefined) options.windowCommand(forMain)
  }
  const perform = (action: ButtonAction): void => {
    if (action === null) return
    if ('command' in action) run(action.command)
    else options.type(action.run ? `${action.text}\r` : action.text)
  }
  const isDown = (number: number, t: number): boolean => held?.number === number || (strike?.number === number && t < strike.until)

  const faceOf = (action: ButtonAction, index: number, t: number): ButtonFace => {
    const claim = claimOf(index + 1)
    const down = isDown(index + 1, t)
    if (claim !== null) return { name: claim.name ?? (claim.legend === '' ? 'Program' : claim.legend), legend: claim.legend, light: down ? 1 : claim.light, on: null }
    const on = action !== null && 'command' in action ? switches[action.command]?.() ?? null : null
    return { name: nameOf(action), legend: legendOf(action), light: action !== null && (down || on === true) ? 1 : 0, on }
  }

  return {
    faces: (t) => settings().buttons.map((action, index) => faceOf(action, index, t)),
    struck: (t) => (strike !== null && t < strike.until ? strike.number - 1 : -1),
    isIdle: (number) => claimOf(number) === null && actionOf(number) === null,
    nextChange: (t) => (strike !== null && t < strike.until ? strike.until : Number.POSITIVE_INFINITY),
    press(number) {
      const claim = claimOf(number)
      held = { number, claim }
      claim?.press()
      onChange()
    },
    release(number, clicked) {
      const claim = held?.number === number ? held.claim : null
      held = null
      if (claim !== null) claim.release(clicked)
      // A program may have taken the key since: then the press was meant for something that it no longer does.
      else if (clicked && claimOf(number) === null) perform(actionOf(number))
      onChange()
    },
    strike(number) {
      strike = { number, until: now() + STRIKE_SECONDS }
      const claim = claimOf(number)
      if (claim === null) perform(actionOf(number))
      else {
        claim.press()
        claim.release(true)
      }
      onChange()
    },
    setClaims(next) {
      programs = next
      onChange()
    },
    setQuestion(next) {
      question = next
      onChange()
    },
  }
}
