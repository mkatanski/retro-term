import type { Settings } from './settings'

export const IPC = {
  appInfo: 'app:info',
  ptySpawn: 'pty:spawn',
  ptyWrite: 'pty:write',
  ptyResize: 'pty:resize',
  ptyAck: 'pty:ack',
  ptyData: 'pty:data',
  ptyExit: 'pty:exit',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',
  clipboardRead: 'clipboard:read',
  clipboardWrite: 'clipboard:write',
  menuCommand: 'menu:command',
  windowCommand: 'window:command',
} as const

export interface AppInfo {
  /** True when an automated test drives the app: noise stands still, randomness is seeded, the test API exists. */
  readonly e2e: boolean
  readonly version: string
  /** Start without the boot sequence, whatever the settings say. */
  readonly skipBoot: boolean
  /** Test switch: behave as if the machine had no WebGPU adapter. */
  readonly simulateNoGpu: boolean
}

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

/** Commands the application menu sends to the renderer. */
export const MENU_COMMANDS = [
  'copy',
  'paste',
  'select-all',
  'clear',
  'zoom-in',
  'zoom-out',
  'zoom-reset',
  'cycle-effects',
  'toggle-sound',
  'toggle-boot-sequence',
  'focus-controls',
  'phosphor-color',
  'phosphor-ice',
  'phosphor-green',
  'phosphor-amber',
] as const
export type MenuCommand = (typeof MENU_COMMANDS)[number]

export const WINDOW_COMMANDS = ['close', 'minimize', 'toggle-fullscreen'] as const
export type WindowCommand = (typeof WINDOW_COMMANDS)[number]

export type Unsubscribe = () => void

/** Exposed by the preload script as `window.retroTerm`. The renderer has no other way out. */
export interface RetroTermBridge {
  readonly app: {
    info(): Promise<AppInfo>
  }
  readonly pty: {
    spawn(options: PtySpawnOptions): Promise<PtySession>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    /** Tells main how many characters were parsed, so it can pause a PTY that floods the renderer. */
    ack(id: string, chars: number): void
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
  }
}

declare global {
  interface Window {
    readonly retroTerm: RetroTermBridge
  }
}
