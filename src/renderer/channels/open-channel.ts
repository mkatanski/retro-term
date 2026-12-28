import type { PtySpawnOptions, RetroTermBridge, Unsubscribe } from '@shared/ipc'
import { isTyped } from '@shared/is-typed'
import { afterExit, exitNotice, noShellNotice } from '../app/shell-exit'
import { createShellLink } from '../app/shell-link'
import { watchCalls } from '../calls'
import { watchProgress } from '../progress'
import { folderOn } from '../terminal'
import type { Channel, ChannelBankOptions } from './channel'
import type { OutputPacer } from './output-pacer'

/** A channel as its bank sees it. */
export interface OpenChannel extends Channel {
  /** Resolves when the shell is there or has failed. */
  start(size: PtySpawnOptions): Promise<void>
  /** Terminal and shell together: they must always agree. */
  resize(size: PtySpawnOptions): void
  setShown(shown: boolean, focused: boolean): void
  setCalling(calling: boolean): void
  /** From now on this is its number. */
  moveTo(number: number): void
  /** Kills the shell and hears nothing more. What is on the screen stays. */
  hangUp(): void
  /** Forgets everything else, too. */
  dispose(): void
}

type Reports = 'onOutput' | 'onParsed' | 'onTitle' | 'onBell' | 'onCopy' | 'onCommand' | 'onCall' | 'onProgress' | 'onChange'

export interface OpenChannelOptions extends Pick<ChannelBankOptions, 'create' | 'now' | 'callSettings' | 'isSeen' | 'stream' | 'onTouched' | Reports> {
  readonly number: number
  /** Knows only the shell of this channel. */
  readonly pty: RetroTermBridge['pty']
  readonly pacer: OutputPacer
  /** Name of the shell until it is known. */
  readonly shell: string
  /** Whether keys that arrive here were meant for a channel that has just closed. */
  readonly isStray: (data: string) => boolean
  /** The shell has ended, or a key has closed the channel of one that failed. */
  readonly onEnded: (channel: OpenChannel, exitCode: number) => void
}

/** Where there never was a shell. */
const NO_SHELL_EXIT_CODE = 1
/** DECSTR: plain letters, plain text, the whole screen to scroll in. What is on the screen stays. */
const SOFT_RESET = '\x1b[!p'

/** One shell with its terminal, its pictures and its calls. */
export function createOpenChannel(options: OpenChannelOptions): OpenChannel {
  const { now, pacer, pty, callSettings, isSeen, isStray, onOutput, onParsed, onTitle, onBell, onCopy, onCommand, onCall, onProgress, onChange, onTouched, onEnded } = options
  const { session, images } = options.create(options.number)
  let { number, shell } = options
  let id: string | null = null
  let host: string | null = null
  let state: Channel['state'] = 'starting'
  let title = ''
  let notice = ''
  let fault = false
  let calling = false
  let startedAt = 0
  let exitCode = NO_SHELL_EXIT_CODE
  let isClosed = false

  const channel: OpenChannel = {
    get number() {
      return number
    },
    get id() {
      return id
    },
    session,
    images,
    get progress() {
      return progress
    },
    get title() {
      return title === '' ? shell : title
    },
    get shell() {
      return shell
    },
    get folder() {
      return host === null ? null : folderOn(host, session.folder)
    },
    get state() {
      return state
    },
    get notice() {
      return notice
    },
    get isWorking() {
      return session.isCommandRunning
    },
    get fault() {
      return fault
    },
    get calling() {
      return calling
    },
    async start(size) {
      startedAt = now()
      try {
        const started = await link.start(size)
        if (isClosed) return
        ;({ id, shell, host } = started)
        if (state === 'starting') state = 'running'
        if (title === '') onTitle(channel)
        onChange()
      } catch (error) {
        if (!isClosed) fail(noShellNotice(error))
      }
    },
    resize({ cols, rows }) {
      session.resize(cols, rows)
      link.resize(cols, rows)
    },
    setShown(shown, focused) {
      output.setShown(shown)
      session.setFocused(focused)
      // Text in composition goes with the keyboard, which another channel has from now on.
      if (!shown) session.setPreedit('')
    },
    setCalling(on) {
      calling = on
    },
    moveTo(next) {
      number = next
    },
    hangUp() {
      if (isClosed) return
      isClosed = true
      link.dispose()
      output.dispose()
      calls.dispose()
      progress.end()
      progress.dispose()
      for (const stop of stops) stop()
    },
    dispose() {
      channel.hangUp()
      images.dispose()
      session.dispose()
    },
  }

  session.followStream(options.stream(channel))

  const onInput = (listener: (data: string) => void): Unsubscribe => session.onInput((data) => {
    if (!isStray(data)) listener(data)
  })

  const output = pacer.channel((data, parsed) => {
    images.receive(data, (text) => { session.write(text, parsed) })
  })

  const link = createShellLink({
    pty,
    session: {
      write: (data, parsed = () => undefined) => { output.write(data, parsed) },
      onInput,
    },
    onOutput: (chars) => { onOutput(channel, chars) },
    onParsed: () => { onParsed(channel) },
    onExit: (code) => {
      exitCode = code
      if (afterExit(code, now() - startedAt) === 'wait') fail(exitNotice(shell, code))
      else onEnded(channel, code)
    },
  })

  const calls = watchCalls({
    session,
    now,
    settings: callSettings,
    isSeen: () => isSeen(channel),
    onCall: () => { onCall(channel) },
  })

  const progress = watchProgress({ session, now, onChange: () => { onProgress(channel) } })

  const { engine } = session
  const touches = [engine.onWriteParsed(() => { onTouched(channel) }), engine.onResize(() => { onTouched(channel) })]

  const stops = [
    ...touches.map((touch) => () => { touch.dispose() }),
    onInput((data) => {
      // The key that closes it goes nowhere: there is no shell any more.
      if (state === 'failed' && isTyped(data)) onEnded(channel, exitCode)
    }),
    session.onTitle((next) => {
      title = next
      onTitle(channel)
    }),
    session.onBell(() => { onBell(channel) }),
    session.onClipboard((encoded) => { onCopy(channel, encoded) }),
    session.onCommandStart(() => {
      fault = false
      onCommand(channel, null)
    }),
    session.onCommandFinished((code) => {
      fault = code !== 0
      onCommand(channel, code)
    }),
  ]

  /** A shell that never got going must not take the reason with it (SHELL-06), nor hide it with what it has set up. */
  function fail(reason: string): void {
    state = 'failed'
    notice = reason
    fault = true
    progress.end()
    session.write(`${SOFT_RESET}\r\n\x1b[1m${reason}\x1b[0m\r\n`, () => {
      if (!isClosed) onParsed(channel)
    })
    onChange()
  }

  return channel
}
