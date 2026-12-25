import type { MenuCommand } from './commands'
import type { Settings } from './settings'

export type { MenuCommand } from './commands'

export const IPC = {
  appInfo: 'app:info',
  ptySpawn: 'pty:spawn',
  ptyWrite: 'pty:write',
  ptyResize: 'pty:resize',
  ptyAck: 'pty:ack',
  ptyKill: 'pty:kill',
  ptyData: 'pty:data',
  ptyExit: 'pty:exit',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',
  clipboardRead: 'clipboard:read',
  clipboardWrite: 'clipboard:write',
  menuCommand: 'menu:command',
  windowCommand: 'window:command',
  windowPlace: 'window:place',
  windowLowered: 'window:lowered',
  callsWaiting: 'app:calls-waiting',
  systemLoad: 'system:load',
  watchProcesses: 'system:watch-processes',
  processes: 'system:processes',
  captureShortcut: 'shortcuts:capture',
  dropDownState: 'shortcuts:drop-down-state',
  dropDownChanged: 'shortcuts:drop-down-changed',
} as const

export interface AppInfo {
  /** True when an automated test drives the app: noise stands still, randomness is seeded, the test API exists. */
  readonly e2e: boolean
  readonly version: string
  /** Start without the boot sequence, whatever the settings say. */
  readonly skipBoot: boolean
  /** Test switch: behave as if the machine had no WebGPU adapter. */
  readonly simulateNoGpu: boolean
  /** Versions of what the app runs on, for the settings screen. */
  readonly electron: string
  readonly chrome: string
}

/** A process of the user, for the radar. */
export interface ProcessInfo {
  readonly pid: number
  readonly parent: number
  /** Base name of the program, at most 32 printable characters. */
  readonly name: string
  /** Percent of one core. */
  readonly cpu: number
  /** Resident memory in bytes. */
  readonly memory: number
}

/** Where the window lies on its display: -1 at the left or top edge, 0 in the middle, 1 at the right or bottom. */
export interface WindowPlace {
  readonly x: number
  readonly y: number
}

/** Whether the shortcut that works in every app could be registered; 'taken' when another app has it. */
export type DropDownState = 'off' | 'ready' | 'taken'

export interface PtySpawnOptions {
  readonly cols: number
  readonly rows: number
}

export interface PtySession {
  readonly id: string
  readonly pid: number
  /** Base name of the shell, e.g. "zsh". */
  readonly shell: string
  /** True when the OSC 133 shell integration was injected. */
  readonly integrated: boolean
}

export interface PtyDataEvent {
  readonly id: string
  readonly data: string
}

export interface PtyExitEvent {
  readonly id: string
  readonly exitCode: number
}

export const WINDOW_COMMANDS = ['close', 'minimize', 'toggle-fullscreen'] as const
export type WindowCommand = (typeof WINDOW_COMMANDS)[number]

export type Unsubscribe = () => void

/** Exposed by the preload script as `window.retroTerm`. The renderer has no other way out. */
export interface RetroTermBridge {
  readonly app: {
    info(): Promise<AppInfo>
    /** How many channels are calling. Main shows it on the Dock icon while another app is in front; 0 takes it back. */
    setCallsWaiting(count: number): void
  }
  readonly pty: {
    spawn(options: PtySpawnOptions): Promise<PtySession>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    /** Tells main how many characters were parsed, so it can pause a PTY that floods the renderer. */
    ack(id: string, chars: number): void
    /** Hangs up. No exit event follows. */
    kill(id: string): void
    onData(listener: (event: PtyDataEvent) => void): Unsubscribe
    onExit(listener: (event: PtyExitEvent) => void): Unsubscribe
  }
  readonly settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
    onChange(listener: (settings: Settings) => void): Unsubscribe
  }
  readonly clipboard: {
    readText(): Promise<string>
    writeText(text: string): Promise<void>
  }
  readonly menu: {
    onCommand(listener: (command: MenuCommand) => void): Unsubscribe
  }
  readonly window: {
    command(command: WindowCommand): void
    /** Announced once at the start and whenever the window has moved. */
    onPlace(listener: (place: WindowPlace) => void): Unsubscribe
    /** The user has called the monitor down from the top edge, and is there. */
    onLowered(listener: () => void): Unsubscribe
  }
  readonly system: {
    /** Load of all cores together, 0..1, about every two seconds and only when it has changed noticeably. */
    onLoad(listener: (load: number) => void): Unsubscribe
    /** Process lists are only made while somebody watches. */
    watchProcesses(on: boolean): void
    onProcesses(listener: (processes: readonly ProcessInfo[]) => void): Unsubscribe
  }
  readonly shortcuts: {
    /** While true no menu item and no global shortcut reacts to the keyboard, so that the page can record one. */
    capture(on: boolean): void
    dropDownState(): Promise<DropDownState>
    onDropDownState(listener: (state: DropDownState) => void): Unsubscribe
  }
}

declare global {
  interface Window {
    readonly retroTerm: RetroTermBridge
  }
}
