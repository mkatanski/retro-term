import { DEFAULT_BUTTONS, sanitizeButtons, type Buttons } from './buttons'
import { sanitizeShortcuts, type ShortcutOverrides } from './commands'

/** The positions of the phosphor switch, clockwise. */
export const PHOSPHOR_IDS = ['color', 'ice', 'green', 'amber', 'p7'] as const
export type PhosphorId = (typeof PHOSPHOR_IDS)[number]

export const EFFECT_LEVELS = ['off', 'subtle', 'full'] as const
export type EffectLevel = (typeof EFFECT_LEVELS)[number]

/**
 * Font sizes in CSS px. VT323 has 12.5 font pixels per em, so on a 2x display each step makes one
 * font pixel exactly one device px larger and the letters stay sharp.
 */
export const FONT_SIZES = [12.5, 18.75, 25, 31.25, 37.5, 43.75, 50] as const

/** Size of everything around the tube, 1 for the one it was drawn at. */
export const CHASSIS_SIZES = [0.6, 0.75, 0.85, 1, 1.15, 1.3, 1.5] as const

/** Seconds a command must have run for its end to be worth a call; 0 never calls. */
export const CALL_AFTER_SECONDS = [0, 5, 10, 30, 60, 300] as const
/** Minutes without input or output before the process radar comes on; 0 never. */
export const IDLE_MINUTES = [0, 1, 3, 5, 10, 30] as const
/** Lines kept above the screen of each channel. */
export const HISTORY_LINES = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000] as const

/** Which Option keys send ESC and the letter instead of typing what the layout gives. */
export const OPTION_AS_ALT = ['off', 'left', 'right', 'both'] as const
export type OptionAsAlt = (typeof OPTION_AS_ALT)[number]

/**
 * What becomes of programs that reach the monitor through their terminal, mostly over ssh (REMOTE-13): the user is asked
 * about those on servers that are not trusted yet, or nobody is asked about and only trusted servers get it, or nobody
 * does. The interface has to be on in any case.
 */
export const REMOTE_PROGRAMS = ['ask', 'trusted', 'off'] as const
export type RemotePrograms = (typeof REMOTE_PROGRAMS)[number]

export interface Settings {
  readonly phosphor: PhosphorId
  /** Knob 1, 0..1. */
  readonly brightness: number
  /** Knob 2, 0..1. */
  readonly glow: number
  /** Knob 3, 0..1. */
  readonly interference: number
  readonly effects: EffectLevel
  /** One of FONT_SIZES. */
  readonly fontSize: number
  readonly sound: boolean
  readonly bootSequence: boolean
  /** How strongly a still picture burns into the phosphor, 0..1. */
  readonly burnIn: number
  /** Dust, fingerprints and the moving reflection on the glass, 0..1. */
  readonly glass: number
  /** The hum and the picture follow the load of the machine. */
  readonly loadReaction: boolean
  /** Pictures appear line by line instead of at once. */
  readonly slowScan: boolean
  /** Loudness of everything, 0..1. */
  readonly volume: number
  /** Share of the mains hum in it, 0..1. */
  readonly hum: number
  readonly keyClicks: boolean
  /** One of CALL_AFTER_SECONDS. */
  readonly callAfter: number
  /** Programs may call, too: with the bell, a notification, or by getting ready for an answer. */
  readonly callPrograms: boolean
  /** A call also shows on the icon in the Dock. */
  readonly callDock: boolean
  /** One of IDLE_MINUTES. */
  readonly idleMinutes: number
  /** The dropped-down monitor leaves again as soon as another app is used. */
  readonly dropDownHides: boolean
  /** One of CHASSIS_SIZES. The size of the window changes nothing about it. */
  readonly chassisSize: number
  /** The window is only the tube and its surround, without the housing. */
  readonly compact: boolean
  /** Absolute path of the shell that new channels start; '' for the one of the system. */
  readonly shell: string
  /** Ask before a channel, the window or the app is closed while a command runs in it. */
  readonly confirmClose: boolean
  /** Programs may put text on the clipboard (OSC 52). They can never read it. */
  readonly clipboardWrite: boolean
  /** Programs may work the monitor and draw on it (docs/api.md). */
  readonly api: boolean
  readonly remotePrograms: RemotePrograms
  /** Scripts of apps may open, show and close channels, and never type (SCRIPT-03). */
  readonly scripting: boolean
  /** Arrows and comparison signs of several characters are drawn as one. */
  readonly ligatures: boolean
  /** `y` copies what the mouse has selected, once (SEL-06). */
  readonly selectionKeys: boolean
  /** Letting go of a selection made with the mouse copies it. */
  readonly copyOnSelect: boolean
  /** Ask before a paste whose lines would run as they arrive. */
  readonly confirmPaste: boolean
  readonly optionAsAlt: OptionAsAlt
  /** Secure keyboard entry of macOS while a program reads a password. */
  readonly secureInput: boolean
  /** One of HISTORY_LINES. */
  readonly historyLines: number
  /** The channels that were open come back after a restart, each with a fresh shell in its folder. */
  readonly restoreChannels: boolean
  /** Programs may name a file on this Mac that holds a picture (kitty, t=f and t=t). */
  readonly pictureFiles: boolean
  /** What the five keys on the chassis do. */
  readonly buttons: Buttons
  readonly shortcuts: ShortcutOverrides
}

export const DEFAULT_SETTINGS: Settings = {
  phosphor: 'amber',
  brightness: 0.65,
  glow: 0.5,
  interference: 0.25,
  effects: 'full',
  fontSize: 25,
  sound: false,
  bootSequence: true,
  burnIn: 0.35,
  glass: 0.4,
  loadReaction: true,
  slowScan: true,
  volume: 0.7,
  hum: 0.5,
  keyClicks: true,
  callAfter: 10,
  callPrograms: true,
  callDock: true,
  idleMinutes: 5,
  dropDownHides: true,
  chassisSize: 1,
  compact: false,
  shell: '',
  confirmClose: true,
  clipboardWrite: true,
  api: true,
  remotePrograms: 'ask',
  scripting: false,
  ligatures: false,
  selectionKeys: true,
  copyOnSelect: false,
  confirmPaste: true,
  optionAsAlt: 'off',
  secureInput: true,
  historyLines: 10_000,
  restoreChannels: true,
  pictureFiles: true,
  buttons: DEFAULT_BUTTONS,
  shortcuts: {},
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const unit = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback

const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback)

const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback

const MAX_PATH = 1024
/** Whether it can be started is found out when it is: a disk may be missing just now. */
const shellPath = (value: unknown, fallback: string): string =>
  typeof value === 'string' && (value === '' || (value.startsWith('/') && value.length <= MAX_PATH && !/\p{Cc}/u.test(value))) ? value : fallback

/** Turns anything read from disk or received over IPC into valid settings. */
export function sanitizeSettings(value: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const raw = isRecord(value) ? value : {}
  return {
    phosphor: oneOf(PHOSPHOR_IDS, raw.phosphor, base.phosphor),
    brightness: unit(raw.brightness, base.brightness),
    glow: unit(raw.glow, base.glow),
    interference: unit(raw.interference, base.interference),
    effects: oneOf(EFFECT_LEVELS, raw.effects, base.effects),
    fontSize: oneOf<number>(FONT_SIZES, raw.fontSize, base.fontSize),
    sound: bool(raw.sound, base.sound),
    bootSequence: bool(raw.bootSequence, base.bootSequence),
    burnIn: unit(raw.burnIn, base.burnIn),
    glass: unit(raw.glass, base.glass),
    loadReaction: bool(raw.loadReaction, base.loadReaction),
    slowScan: bool(raw.slowScan, base.slowScan),
    volume: unit(raw.volume, base.volume),
    hum: unit(raw.hum, base.hum),
    keyClicks: bool(raw.keyClicks, base.keyClicks),
    callAfter: oneOf<number>(CALL_AFTER_SECONDS, raw.callAfter, base.callAfter),
    callPrograms: bool(raw.callPrograms, base.callPrograms),
    callDock: bool(raw.callDock, base.callDock),
    idleMinutes: oneOf<number>(IDLE_MINUTES, raw.idleMinutes, base.idleMinutes),
    dropDownHides: bool(raw.dropDownHides, base.dropDownHides),
    chassisSize: oneOf<number>(CHASSIS_SIZES, raw.chassisSize, base.chassisSize),
    compact: bool(raw.compact, base.compact),
    shell: shellPath(raw.shell, base.shell),
    confirmClose: bool(raw.confirmClose, base.confirmClose),
    clipboardWrite: bool(raw.clipboardWrite, base.clipboardWrite),
    api: bool(raw.api, base.api),
    remotePrograms: oneOf(REMOTE_PROGRAMS, raw.remotePrograms, base.remotePrograms),
    scripting: bool(raw.scripting, base.scripting),
    ligatures: bool(raw.ligatures, base.ligatures),
    selectionKeys: bool(raw.selectionKeys, base.selectionKeys),
    copyOnSelect: bool(raw.copyOnSelect, base.copyOnSelect),
    confirmPaste: bool(raw.confirmPaste, base.confirmPaste),
    optionAsAlt: oneOf(OPTION_AS_ALT, raw.optionAsAlt, base.optionAsAlt),
    secureInput: bool(raw.secureInput, base.secureInput),
    historyLines: oneOf<number>(HISTORY_LINES, raw.historyLines, base.historyLines),
    restoreChannels: bool(raw.restoreChannels, base.restoreChannels),
    pictureFiles: bool(raw.pictureFiles, base.pictureFiles),
    buttons: sanitizeButtons(raw.buttons, base.buttons),
    shortcuts: sanitizeShortcuts(raw.shortcuts, base.shortcuts),
  }
}
