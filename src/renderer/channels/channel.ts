import type { PtySpawnOptions, RetroTermBridge } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { TerminalSession } from '../terminal'

/** The pictures of one channel, as images/ makes them. */
export interface ImageLayer {
  /** Takes picture data out of the stream and returns what the terminal must parse instead. */
  receive(data: string): string
  visible(t: number, metrics: GridMetrics, instantly: boolean): readonly ScreenImage[]
  isAnimating(t: number): boolean
  dispose(): void
}

/** A shell with everything that belongs to it. The same object for as long as the channel is open. */
export interface Channel {
  /** 1..MAX_CHANNELS; never changes. */
  readonly number: number
  /** PtySession.id of its shell; null until there is one. */
  readonly id: string | null
  readonly session: TerminalSession
  readonly images: ImageLayer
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
  /** The last command failed, or the shell itself. */
  readonly fault: boolean
  readonly calling: boolean
}

export interface ChannelBankOptions {
  readonly pty: RetroTermBridge['pty']
  /** Of the terminal on the screen. */
  readonly size: () => PtySpawnOptions
  /** Makes the terminal of a new channel. Called for channel 1 while the bank itself is being made. */
  readonly create: (number: number) => { readonly session: TerminalSession; readonly images: ImageLayer }
  /** Seconds, on the clock of the `t` handed to the bank. */
  readonly now: () => number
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
  /** Null: a command has started. */
  readonly onCommand: (channel: Channel, exitCode: number | null) => void
  /** Once per call, not again while the channel is still calling. */
  readonly onCall: (channel: Channel) => void
  /** Something the lamps or the state of a channel depend on is different now. */
  readonly onChange: () => void
  /** The last shell has ended or was closed. Its channel stays shown, and nothing can be opened any more. */
  readonly onEmpty: (exitCode: number) => void
}
