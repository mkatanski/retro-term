import type { PtySpawnOptions } from '@shared/ipc'
import { isTyped } from '@shared/is-typed'
import { createCallList } from '../calls'
import type { ChannelState } from '../contracts/signal'
import type { Channel, ChannelBankOptions } from './channel'
import { createClosedChannels } from './closed-channels'
import { channelLamps, nextBlink, type LampScene } from './lamps'
import { createNextTurn } from './next-turn'
import { isChannelNumber, lowestFree, nearest, next } from './numbers'
import { createOpenChannel, type OpenChannel } from './open-channel'
import { createOutputPacer } from './output-pacer'
import { createSwitchboard } from './switchboard'

/** `none`: no closed channel waits any more. `full`: every number is in use, and it goes on waiting. */
export type UndoOutcome = 'done' | 'none' | 'full'

/** Up to MAX_CHANNELS shells, one of them on the screen (4.16), and the calls of all (4.17). */
export interface ChannelBank {
  /** There always is one, before start() and after the last shell, too. */
  readonly shown: Channel
  /** By number. */
  readonly open: readonly Channel[]
  /** The open ones and those that are closed but may come back. */
  readonly living: readonly Channel[]
  /** Numbers of the channels that are calling, in ascending order. */
  readonly calling: readonly number[]
  /** Numbers of the channels with progress, as the lamps last showed it (TERM-15). */
  readonly busy: readonly number[]
  /** Calls raised since the start. */
  readonly calls: number
  /** Starts the shells of the first channels. Resolves when the one shown is there or has failed. */
  start(): Promise<void>
  /** Opens the lowest free number, in this folder or in that of the channel shown, and shows it. False when all are in use. */
  openNew(folder?: string | null): boolean
  /** Opens a shell when the number is free. */
  show(number: number): void
  /** To the next or previous open one. */
  step(direction: 1 | -1): void
  /** Shows the channel that has been calling longest. False when none is. */
  showCalling(): boolean
  /**
   * The neighbour is shown when it was on the screen. Its shell goes on unseen for UNDO_SECONDS and is killed then,
   * or at once when it is the last one or has none that runs (CHAN-09).
   */
  close(number: number): void
  /** A closed channel waits, and there is a number for it. */
  readonly canReopen: boolean
  /** Shows the channel that was closed last again, with its number or the lowest free one. */
  undoClose(): UndoOutcome
  /** For tests: the closed ones have waited this much longer. */
  passTime(seconds: number): void
  /** The monitor itself has something to ask about the channel of this shell, PtySession.id. */
  raiseCall(id: string): void
  /** The user is there: a key or the mouse. Answers the call of the shown channel. */
  seen(t: number): void
  /** For the shown channel. Others keep their size, shell and terminal alike, until they are shown. */
  resize(size: PtySpawnOptions): void
  /** Call once per frame. A call that has been in view for 5 s is answered here. */
  lamps(t: number, reducedMotion: boolean): ChannelState
  /** When lamps() will tell something else without anything happening; Infinity for never. */
  nextChange(t: number, reducedMotion: boolean): number
}

/** What to call a shell nobody has heard of yet. */
const UNKNOWN_SHELL = 'The shell'
/** Seconds. Whoever is typing when a key closes a failed channel goes on for a while, until a pause this long. */
const TYPING_PAUSE = 0.3

export function createChannelBank(options: ChannelBankOptions): ChannelBank {
  const { size, now, later, restored, isSeen, onShown, onChange, onCall, onClosed, onEmpty } = options
  const first = restored ?? { open: [1], shown: 1 }
  const switchboard = createSwitchboard(options.pty)
  const pacer = createOutputPacer(createNextTurn())
  const calls = createCallList()
  const closed = createClosedChannels<OpenChannel>({ now, later, end: (channel) => { channel.dispose() } })
  let shown = connect(first.shown, UNKNOWN_SHELL)
  let open: readonly OpenChannel[] = first.open.map((number) => (number === shown.number ? shown : connect(number, UNKNOWN_SHELL)))
  /** The last shell is gone: the monitor is going dark. */
  let isOver = false
  /** Before this, keys are still meant for a channel that a key has closed; the shell of its neighbour must not run them. */
  let strayUntil = Number.NEGATIVE_INFINITY
  let lamps: ChannelState | null = null
  let busy: readonly number[] = []

  /** A closed channel goes on, but nobody hears of it (CHAN-10). */
  function whileOpen<Rest extends readonly unknown[]>(report: (channel: Channel, ...rest: Rest) => void) {
    return (channel: Channel, ...rest: Rest): void => {
      if (open.some((one) => one === channel)) report(channel, ...rest)
    }
  }

  function connect(number: number, shell: string): OpenChannel {
    return createOpenChannel({
      ...options,
      number,
      shell,
      pty: switchboard.line(),
      pacer,
      onOutput: whileOpen(options.onOutput),
      onParsed: whileOpen(options.onParsed),
      onTitle: whileOpen(options.onTitle),
      onBell: whileOpen(options.onBell),
      onCopy: whileOpen(options.onCopy),
      onCommand: whileOpen(options.onCommand),
      onProgress: whileOpen(options.onProgress),
      onCall: whileOpen(raise),
      onChange: () => {
        // Nobody would see why the shell of a closed one has failed.
        for (const channel of closed.list) if (channel.state === 'failed') forget(channel)
        onChange()
      },
      isStray,
      onEnded: (channel, exitCode) => {
        if (channel.state === 'failed') strayUntil = now() + TYPING_PAUSE
        end(channel, exitCode)
      },
    })
  }

  function isStray(data: string): boolean {
    if (now() >= strayUntil || !isTyped(data)) return false
    strayUntil = now() + TYPING_PAUSE
    return true
  }

  const numbers = (): readonly number[] => open.map(({ number }) => number)
  const find = (number: number): OpenChannel | undefined => open.find((channel) => channel.number === number)

  const markCalling = (): void => {
    for (const channel of open) channel.setCalling(calls.numbers.includes(channel.number))
  }

  function raise(channel: Channel): void {
    if (!calls.raise(channel.number, now())) return
    markCalling()
    onCall(channel)
    onChange()
  }

  const answer = (number: number): boolean => {
    if (!calls.answer(number)) return false
    markCalling()
    return true
  }

  const scene = (): LampScene => ({ open: numbers(), shown: shown.number, busy, calling: calls.numbers, callingSince: calls.since })

  const putInFront = (channel: OpenChannel): void => {
    const previous = shown
    shown = channel
    previous.setShown(false, false)
    channel.resize(size())
    channel.setShown(true, isSeen(channel))
    // The end of its shell may have been waiting. Then it is closed by now, and the neighbour is shown.
    if (shown === channel) onShown(channel, previous)
  }

  const switchTo = (channel: OpenChannel | undefined): void => {
    if (isOver || channel === undefined || channel === shown) return
    strayUntil = Number.NEGATIVE_INFINITY
    putInFront(channel)
    onChange()
  }

  const add = (channel: OpenChannel): void => {
    open = [...open, channel].sort((one, other) => one.number - other.number)
    switchTo(channel)
  }

  const openAt = (number: number, wanted: string | null = null): void => {
    const { shell } = shown
    const folder = wanted ?? shown.folder
    const channel = connect(number, shell)
    add(channel)
    void channel.start({ ...size(), ...(folder === null ? {} : { cwd: folder }) })
  }

  /** Its number is free, and its neighbour is shown instead of it. */
  const leave = (channel: OpenChannel): void => {
    open = open.filter((other) => other !== channel)
    const neighbour = find(nearest(numbers(), channel.number))
    if (channel === shown && neighbour !== undefined) putInFront(neighbour)
  }

  /** A closed one does not come back. */
  function forget(channel: OpenChannel): void {
    if (closed.take(channel)) channel.dispose()
  }

  function end(channel: OpenChannel, exitCode: number): void {
    forget(channel)
    if (isOver || !open.includes(channel)) return
    channel.hangUp()
    answer(channel.number)
    if (open.length === 1) {
      isOver = true
      closed.endAll()
      onChange()
      onEmpty(exitCode)
      return
    }
    leave(channel)
    channel.dispose()
    onChange()
  }

  const rest = (channel: OpenChannel, isResting: boolean): void => {
    if (channel.id !== null) options.pty.rest(channel.id, isResting)
  }

  return {
    get shown() {
      return shown
    },
    get open() {
      return open
    },
    get living() {
      return [...open, ...closed.list]
    },
    get calling() {
      return calls.numbers
    },
    get busy() {
      return busy
    },
    get calls() {
      return calls.raised
    },
    async start() {
      const begin = (channel: OpenChannel): Promise<void> => {
        channel.resize(size())
        return channel.start({ ...size(), ...(restored === null ? {} : { remembered: channel.number }) })
      }
      const others = open.filter((channel) => channel !== shown)
      shown.resize(size())
      shown.setShown(true, isSeen(shown))
      onShown(shown, null)
      await begin(shown)
      for (const channel of others) if (open.includes(channel) && !isOver) void begin(channel)
    },
    openNew(folder) {
      const number = lowestFree(numbers())
      if (isOver || number === null) return false
      openAt(number, folder)
      return true
    },
    show(number) {
      const channel = find(number)
      if (channel === undefined && !isOver && isChannelNumber(number)) openAt(number)
      else switchTo(channel)
    },
    step(direction) {
      switchTo(find(next(numbers(), shown.number, direction)))
    },
    showCalling() {
      const number = calls.longestWaiting(shown.number)
      if (number === null) return false
      switchTo(find(number))
      return true
    },
    close(number) {
      const channel = find(number)
      if (channel === undefined || isOver) return
      if (channel.state !== 'running' || open.length === 1) {
        end(channel, 0)
        return
      }
      rest(channel, true)
      answer(number)
      closed.keep(channel)
      leave(channel)
      onChange()
      if (closed.list.includes(channel)) onClosed(channel)
    },
    get canReopen() {
      return closed.latest !== null && lowestFree(numbers()) !== null
    },
    undoClose() {
      const channel = closed.latest
      if (channel === null) return 'none'
      const number = find(channel.number) === undefined ? channel.number : lowestFree(numbers())
      if (number === null) return 'full'
      closed.take(channel)
      rest(channel, false)
      channel.moveTo(number)
      add(channel)
      return 'done'
    },
    passTime(seconds) {
      closed.passTime(seconds)
    },
    raiseCall(id) {
      const channel = open.find((one) => one.id === id)
      if (channel !== undefined) raise(channel)
    },
    seen() {
      if (isSeen(shown) && answer(shown.number)) onChange()
    },
    resize(wanted) {
      shown.resize(wanted)
    },
    lamps(t, reducedMotion) {
      if (calls.look(t, isSeen(shown) ? shown.number : null)) {
        markCalling()
        onChange()
      }
      busy = open.filter(({ progress }) => progress.at(t) !== null).map(({ number }) => number)
      const current = channelLamps(scene(), t, reducedMotion)
      const isSame = lamps?.active === current.active && lamps.lamps.every((light, index) => light === current.lamps[index])
      if (!isSame) lamps = current
      return lamps ?? current
    },
    nextChange: (t, reducedMotion) => Math.min(nextBlink(scene(), t, reducedMotion), calls.nextLook(t), ...open.map(({ progress }) => progress.nextChange(t))),
  }
}
