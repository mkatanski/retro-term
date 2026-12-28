import type { PtySpawnOptions, RestoredChannels, RetroTermBridge } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { ImageLayer } from '../images'
import type { ProgressWatch } from '../progress'
import type { StreamListener, TerminalSession } from '../terminal'

/** A shell with everything that belongs to it. The same object for as long as the channel is open. */
export interface Channel {
  /** 1..MAX_CHANNELS. Only one that comes back after it was closed may get another one (CHAN-09). */
  readonly number: number
  /** PtySession.id of its shell; null until there is one. */
  readonly id: string | null
  readonly session: TerminalSession
  readonly images: ImageLayer
  /** How far the program in it is (TERM-13). */
  readonly progress: Pick<ProgressWatch, 'at' | 'nextChange'>
  /** Set by the shell or a program in it, else the name of the shell. */
  readonly title: string
  /** Name of the shell, e.g. "zsh". */
  readonly shell: string
  /** Where its shell is, if it has said so and means this machine. */
  readonly folder: string | null
  /** `failed`: it shows why there is no shell, and a key closes it. */
  readonly state: 'starting' | 'running' | 'failed'
  /** Why it failed, as written on its screen; '' otherwise. */
  readonly notice: string
  /** Its shell says that it carries out a command. Never of a shell without marks. */
  readonly isWorking: boolean
  /** The last command failed, or the shell itself. */
  readonly fault: boolean
  readonly calling: boolean
}

export interface ChannelBankOptions {
  readonly pty: RetroTermBridge['pty']
  /** Of the terminal on the screen. */
  readonly size: () => PtySpawnOptions
  /** Makes the terminal of a new channel. Called for the first ones while the bank itself is being made. */
  readonly create: (number: number) => { readonly session: TerminalSession; readonly images: ImageLayer }
  /** Seconds, on the clock of the `t` handed to the bank. */
  readonly now: () => number
  /** On the same clock. Runs also while no frame is drawn. */
  readonly later: (run: () => void, seconds: number) => () => void
  /** The channels from before the restart (APP-17); null for one ordinary channel. */
  readonly restored: RestoredChannels | null
  readonly callSettings: () => Pick<Settings, 'callAfter' | 'callPrograms'>
  /** Shown in a focused window. */
  readonly isSeen: (channel: Channel) => boolean
  /** Another channel is on the screen. `previous` is null at the start; when it has been closed, it is gone after this. */
  readonly onShown: (channel: Channel, previous: Channel | null) => void
  /** Output has arrived but is not parsed yet. */
  readonly onOutput: (channel: Channel, chars: number) => void
  readonly onParsed: (channel: Channel) => void
  readonly onTitle: (channel: Channel) => void
  readonly onBell: (channel: Channel) => void
  /** A program wants this on the clipboard, encoded as for decodeClipboard(). */
  readonly onCopy: (channel: Channel, encoded: string) => void
  /** The text on its screen or the size of that may be another one, also while it is closed and may come back. */
  readonly onTouched: (channel: Channel) => void
  /** Hears what programs of this channel say to the monitor through their terminal, also while it is closed and may come back. */
  readonly stream: (channel: Channel) => StreamListener
  /** Null: a command has started. */
  readonly onCommand: (channel: Channel, exitCode: number | null) => void
  /** Once per call, not again while the channel is still calling. */
  readonly onCall: (channel: Channel) => void
  /** Its progress is another one, or will be: see ProgressWatch.onChange. */
  readonly onProgress: (channel: Channel) => void
  /** Something the lamps or the state of a channel depend on is different now. */
  readonly onChange: () => void
  /** The user has closed this one and can bring it back for UNDO_SECONDS. Its neighbour is shown by now. */
  readonly onClosed: (channel: Channel) => void
  /** The last shell has ended or was closed. Its channel stays shown, and nothing can be opened any more. */
  readonly onEmpty: (exitCode: number) => void
}
