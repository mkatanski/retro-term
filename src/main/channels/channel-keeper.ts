import type { OpenChannels, RestoredChannels } from '@shared/ipc'
import type { ShellStart } from '../pty/pty-manager'
import { NO_CHANNELS, sanitizeChannels, type StoredChannel, type StoredChannels } from './stored-channels'

export interface ChannelKeeperOptions {
  readonly file: { read: () => Record<string, unknown> | undefined; save: (value: unknown) => void }
  /** The setting `restoreChannels`. */
  readonly isOn: () => boolean
  /** Null for a shell that does not run any more. */
  readonly startedAs: (id: string) => ShellStart | null
}

/**
 * Remembers which channels are open, for the next start (APP-17, APP-18). The page says which shell is where; what
 * shell that is main knows itself, so that no path of a program ever comes from the page.
 */
export class ChannelKeeper {
  readonly #options: ChannelKeeperOptions
  #stored: StoredChannels
  /** What the page has told last. */
  #current: StoredChannels | null = null
  /** The channels the page was told to open, until it has done so. */
  readonly #offered = new Map<number, StoredChannel>()
  /** Where each shell was last on this machine. */
  readonly #folders = new Map<string, string>()

  constructor(options: ChannelKeeperOptions) {
    this.#options = options
    this.#stored = sanitizeChannels(options.file.read())
  }

  /** For a page that has just been loaded: after a start, but also after the page before it has crashed. */
  restored(): RestoredChannels | null {
    this.#offered.clear()
    const { open, shown } = this.#stored
    if (!this.#options.isOn() || open.length === 0) return null
    for (const channel of open) this.#offered.set(channel.number, channel)
    return { open: open.map(({ number }) => number), shown }
  }

  /** What the channel of this number had. Once: whoever opens that number again gets an ordinary one. */
  recall(number: number): StoredChannel | null {
    const channel = this.#offered.get(number) ?? null
    this.#offered.delete(number)
    return channel
  }

  remember({ open, shown }: OpenChannels): void {
    const known = open.flatMap(({ number, id, folder }): StoredChannel[] => {
      const start = this.#options.startedAs(id)
      if (start === null) return []
      if (folder !== null) this.#folders.set(id, folder)
      return [{ number, shell: start.shell, folder: this.#folders.get(id) ?? start.folder }]
    })
    // Every shell gone at once: the app is ending, or the page has crashed. That is when they are to come back.
    if (known.length === 0 && open.length > 0) return
    for (const id of this.#folders.keys()) if (this.#options.startedAs(id) === null) this.#folders.delete(id)
    this.#current = sanitizeChannels({ open: known, shown })
    this.#write(this.#current)
  }

  settingChanged(): void {
    if (!this.#options.isOn()) this.#write(NO_CHANNELS)
    else if (this.#current !== null) this.#write(this.#current)
  }

  #write(channels: StoredChannels): void {
    const next = this.#options.isOn() ? channels : NO_CHANNELS
    if (JSON.stringify(next) === JSON.stringify(this.#stored)) return
    this.#stored = next
    this.#options.file.save(next)
  }
}
