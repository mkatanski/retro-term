import type { ApiAnswer, ApiNotice, ApiRequest, PartState, PartWatch, RemoteHolder, RemoteQuestion, RemoteVerdict, StreamHeard, TrustedServer } from './api'
import type { CommandId, MenuCommand } from './commands'
import type { ScriptAnswer, ScriptRequest } from './scripting'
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
  ptyJob: 'pty:job',
  ptyRest: 'pty:rest',
  channelsRestored: 'channels:restored',
  channelsOpen: 'channels:open',
  shells: 'shells:list',
  linkOpen: 'links:open',
  pictureRead: 'pictures:read',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',
  clipboardRead: 'clipboard:read',
  clipboardWrite: 'clipboard:write',
  menuCommand: 'menu:command',
  menuPopUp: 'menu:pop-up',
  menuClosed: 'menu:closed',
  windowCommand: 'window:command',
  windowPlace: 'window:place',
  windowLowered: 'window:lowered',
  windowFullScreen: 'window:full-screen',
  windowDrawn: 'window:drawn',
  callsWaiting: 'app:calls-waiting',
  dockProgress: 'app:dock-progress',
  systemLoad: 'system:load',
  watchProcesses: 'system:watch-processes',
  processes: 'system:processes',
  captureShortcut: 'shortcuts:capture',
  dropDownState: 'shortcuts:drop-down-state',
  dropDownChanged: 'shortcuts:drop-down-changed',
  secureInputShow: 'secure-input:show',
  secureInputToggle: 'secure-input:toggle',
  secureInputChanged: 'secure-input:changed',
  apiRequest: 'api:request',
  apiAnswer: 'api:answer',
  apiNotice: 'api:notice',
  apiGone: 'api:gone',
  remoteHear: 'remote:hear',
  remoteQuestion: 'remote:question',
  remoteWithdrawn: 'remote:withdrawn',
  remoteAnswer: 'remote:answer',
  remoteLights: 'remote:lights',
  remoteTakeBack: 'remote:take-back',
  remoteBegun: 'remote:begun',
  remoteTrusted: 'remote:trusted',
  remoteTrustedChanged: 'remote:trusted-changed',
  remoteForget: 'remote:forget',
  remoteWatch: 'remote:watch',
  remotePart: 'remote:part',
  scriptRequest: 'script:request',
  scriptAnswer: 'script:answer',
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
  /** Whether scripts can reach the app at all: only a packed one has a dictionary (SCRIPT-01). */
  readonly scripting: boolean
  /** Whether pictures can be read from shared memory: only when the app was built with its addon (IMG-12). */
  readonly sharedMemory: boolean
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

export interface PtySize {
  readonly cols: number
  readonly rows: number
}

export interface PtySpawnOptions extends PtySize {
  /** Where the shell starts. The home directory when it is left out or not there. */
  readonly cwd?: string
  /** A number of RestoredChannels: the shell this channel had, where it was, instead of `cwd`. Main knows both. */
  readonly remembered?: number
}

/** The channels that come back after a restart (APP-17), in ascending order. At least one. */
export interface RestoredChannels {
  readonly open: readonly number[]
  /** One of `open`. */
  readonly shown: number
}

/** The channels as they are, for the next start. None once the user has closed the last one. */
export interface OpenChannels {
  readonly open: readonly {
    readonly number: number
    /** PtySession.id of its shell. */
    readonly id: string
    /** Where the shell says it is; null when it has not said so, or means another machine. */
    readonly folder: string | null
  }[]
  readonly shown: number
}

export interface PtySession {
  readonly id: string
  readonly pid: number
  /** Base name of the shell, e.g. "zsh". */
  readonly shell: string
  /** True when the OSC 133 shell integration was injected. */
  readonly integrated: boolean
  /** What this machine was called when the shell started, and so what the shell calls it (OSC 7). */
  readonly host: string
}

export interface PtyDataEvent {
  readonly id: string
  readonly data: string
}

export interface PtyExitEvent {
  readonly id: string
  readonly exitCode: number
}

/** Every command of the table that main carries out. */
export const WINDOW_COMMANDS = ['close', 'minimize', 'full-screen', 'window-zoom', 'drop-down'] as const satisfies readonly Exclude<CommandId, MenuCommand>[]
export type WindowCommand = (typeof WINDOW_COMMANDS)[number]

/** A shell that is installed on this machine. */
export interface ShellInfo {
  readonly path: string
  /** Base name, e.g. "fish"; with its origin when there is another of that name, e.g. "bash (Homebrew)". */
  readonly name: string
  /** It gets the integration: marks for commands, their exit codes and the working directory. */
  readonly integrated: boolean
}

export interface ShellList {
  /** What an empty `shell` in the settings stands for. */
  readonly system: string
  /** Those that can be started now. The one in the settings is among them unless it is gone. */
  readonly shells: readonly ShellInfo[]
}

/** `shown`: opening it would have run something, so the Finder shows where it is. */
export type LinkOutcome = 'opened' | 'shown' | 'refused'

/** What may be files, as read from the text of a channel (APP-16). Main finds out whether one is there. */
export interface NamedFiles {
  /** PtySession.id of the shell. */
  readonly session: string
  /** Where that shell is; null when it has not said so. */
  readonly folder: string | null
  /** The likeliest first. */
  readonly names: readonly string[]
}

/** What the menu under the pointer is about. */
export interface PopUpContext {
  readonly hasSelection: boolean
  /** The target of the link under the pointer, or null. */
  readonly link: string | null
  /** The word under the pointer (APP-16). The page has it selected until the menu is closed. */
  readonly word?: string
  /** Left out where the text is that of another host. */
  readonly files?: NamedFiles
}

/** Whole percent; 'unknown' when it cannot be told how far something is, null when there is nothing to show. */
export type DockProgress = number | 'unknown' | null

/** Secure keyboard entry of macOS: while it is on, no other app can listen to the keys (SEC-01). */
export interface SecureInputState {
  readonly on: boolean
  /** The user has switched it on, and it stays so for as long as the window has the keyboard (SEC-03). */
  readonly byHand: boolean
}

export type PictureFileKind = 'file' | 'temporary' | 'memory'

/** A picture that a program names the file of instead of sending it (kitty graphics protocol). */
export interface PictureFileRequest {
  /** With `memory` the name of an object in shared memory. */
  readonly path: string
  /** Which bytes of the file; `size` 0 stands for all the others. */
  readonly offset: number
  readonly size: number
  /** The program wants a temporary one deleted afterwards, and so does it with shared memory. Main does so only when it was made for that. */
  readonly kind: PictureFileKind
  /** Bare pixels, which nobody can tell from the content of any other file. */
  readonly isRaw: boolean
}

export type Unsubscribe = () => void

/** Exposed by the preload script as `window.retroTerm`. The renderer has no other way out. */
export interface RetroTermBridge {
  readonly app: {
    info(): Promise<AppInfo>
    /** How many channels are calling. Main shows it on the Dock icon while another app is in front; 0 takes it back. */
    setCallsWaiting(count: number): void
    /** How far the program in the channel shown is. Main shows it on the Dock icon while another app is in front. */
    setDockProgress(progress: DockProgress): void
  }
  readonly pty: {
    spawn(options: PtySpawnOptions): Promise<PtySession>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    /** Tells main how many characters were parsed, so it can pause a PTY that floods the renderer. */
    ack(id: string, chars: number): void
    /** Hangs up. No exit event follows. */
    kill(id: string): void
    /** Name of the program that has the terminal, or null while it is the shell itself. */
    job(id: string): Promise<string | null>
    /** The user has closed its channel, which may come back within seconds: it goes on, but counts for nothing (CHAN-10). */
    rest(id: string, on: boolean): void
    onData(listener: (event: PtyDataEvent) => void): Unsubscribe
    onExit(listener: (event: PtyExitEvent) => void): Unsubscribe
  }
  readonly channels: {
    /** Null for a start with one ordinary channel. */
    restored(): Promise<RestoredChannels | null>
    /** Nothing else is ever stored of them (APP-18). */
    remember(channels: OpenChannels): void
  }
  readonly shells: {
    list(): Promise<ShellList>
  }
  readonly links: {
    /** Only web, mail and file addresses are opened. */
    open(target: string): Promise<LinkOutcome>
  }
  readonly files: {
    /** Where a file that was dropped on the page lies; '' for one that is not on the disk. */
    pathOf(file: File): string
    /** What is in the file of a picture; null whatever the reason that it is not to be had. */
    readPicture(request: PictureFileRequest): Promise<Uint8Array<ArrayBuffer> | null>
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
    /** Opens the context menu at the pointer. What is chosen comes back as a command. */
    popUp(context: PopUpContext): void
    /** That menu is gone, and what was chosen in it is done. */
    onClosed(listener: () => void): Unsubscribe
  }
  readonly window: {
    command(command: WindowCommand): void
    /** Announced once at the start and whenever the window has moved. */
    onPlace(listener: (place: WindowPlace) => void): Unsubscribe
    /** The user has called the monitor down from the top edge, and is there. */
    onLowered(listener: () => void): Unsubscribe
    /** Whether the window has a space of macOS to itself: announced at the start and at every change. */
    onFullScreen(listener: (on: boolean) => void): Unsubscribe
    /** The monitor has been drawn in another size: its shadow has to be made anew. */
    drawn(): void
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
  /** Main alone decides: it goes off even when the page is gone. */
  readonly secureInput: {
    /** The shell on the tube, by PtySession.id; null while there is none. Only its passwords count. */
    show(id: string | null): void
    /** Switches it on by hand, or off again. Returns what holds now. */
    toggle(): Promise<SecureInputState>
    onChange(listener: (state: SecureInputState) => void): Unsubscribe
  }
  /** Programs that work the monitor (docs/api.md). Main has checked who they are and what they say. */
  readonly api: {
    onRequest(listener: (request: ApiRequest) => void): Unsubscribe
    answer(answer: ApiAnswer): void
    notify(notice: ApiNotice): void
    /** A client has left: everything it held is to go. */
    onGone(listener: (client: number) => void): Unsubscribe
  }
  /** Programs that reach the monitor through their terminal (docs/PRD-remote.md). Main alone knows their secrets and what they may. */
  readonly remote: {
    /** Something that the shell of `session` has printed. Resolves when the text behind it may follow. */
    hear(session: string, heard: StreamHeard): Promise<void>
    onQuestion(listener: (question: RemoteQuestion) => void): Unsubscribe
    /** Nobody waits for the answer to this question any more. */
    onWithdrawn(listener: (question: number) => void): Unsubscribe
    answer(question: number, verdict: RemoteVerdict): void
    /** The shells with a program that works the monitor that way, whenever that changes. */
    onLights(listener: (sessions: readonly string[]) => void): Unsubscribe
    /** Whoever works it in this channel is to let go at once. */
    takeBack(session: string): void
    /** A program on a trusted server has the monitor, and nobody was asked (REMOTE-24). */
    onBegun(listener: (holder: RemoteHolder) => void): Unsubscribe
    /** The servers that are not asked about, the oldest first. Main alone puts one there. */
    trusted(): Promise<readonly TrustedServer[]>
    onTrusted(listener: (servers: readonly TrustedServer[]) => void): Unsubscribe
    /** Takes one off that list, by its `id`, or all. Counts at once, also for what has the monitor (REMOTE-25). */
    forget(server: number | 'all'): void
    /** Which parts of a channel main wants to know of, whenever that changes (docs/PRD-remote.md, 4.5). */
    onWatch(listener: (watch: PartWatch) => void): Unsubscribe
    /** Where the part with these marks is now. Told once for each one that is watched, and then whenever it changes. */
    part(session: string, marks: string, state: PartState): void
  }
  /** Scripts of the user (SCRIPT-02). Main has checked who they are and what they want; one request at a time. */
  readonly script: {
    onRequest(listener: (request: ScriptRequest) => void): Unsubscribe
    answer(answer: ScriptAnswer): void
  }
}

declare global {
  interface Window {
    readonly retroTerm: RetroTermBridge
  }
}
