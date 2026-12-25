import type { PtySpawnOptions } from '@shared/ipc'
import { isTyped } from '@shared/is-typed'
import { createCallList } from '../calls'
import type { ChannelState } from '../contracts/signal'
import type { Channel, ChannelBankOptions } from './channel'
import { channelLamps, nextBlink, type LampScene } from './lamps'
import { createNextTurn } from './next-turn'
import { isChannelNumber, lowestFree, nearest, next } from './numbers'
import { createOpenChannel, type OpenChannel } from './open-channel'
import { createOutputPacer } from './output-pacer'
import { createSwitchboard } from './switchboard'

/** Up to MAX_CHANNELS shells, one of them on the screen (4.16), and the calls of all (4.17). */
export interface ChannelBank {
  /** There always is one, before start() and after the last shell, too. */
  readonly shown: Channel
  /** By number. */
  readonly open: readonly Channel[]
  /** Numbers of the channels that are calling, in ascending order. */
  readonly calling: readonly number[]
  /** Calls raised since the start. */
  readonly calls: number
  /** Starts the shell of channel 1. Resolves when it is there or has failed. */
  start(): Promise<void>
  /** Opens the lowest free number and shows it. False when all are in use. */
  openNew(): boolean
  /** Opens a shell when the number is free. */
  show(number: number): void
  /** To the next or previous open one. */
  step(direction: 1 | -1): void
  /** Shows the channel that has been calling longest. False when none is. */
  showCalling(): boolean
  /** Kills its shell. The neighbour is shown when it was on the screen. */
  close(number: number): void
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
  const { size, now, isSeen, onShown, onChange, onCall, onEmpty } = options
  const switchboard = createSwitchboard(options.pty)
  const pacer = createOutputPacer(createNextTurn())
  const calls = createCallList()
  let shown = connect(1, UNKNOWN_SHELL)
  let open: readonly OpenChannel[] = [shown]
  /** The last shell is gone: the monitor is going dark. */
  let isOver = false
  /** Before this, keys are still meant for a channel that a key has closed; the shell of its neighbour must not run them. */
  let strayUntil = Number.NEGATIVE_INFINITY
  let lamps: ChannelState | null = null

  function connect(number: number, shell: string): OpenChannel {
    return createOpenChannel({
      ...options,
      number,
      shell,
      pty: switchboard.line(),
      pacer,
      onCall: (channel) => {
        if (!calls.raise(number, now())) return
        markCalling()
        onCall(channel)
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

  const answer = (number: number): boolean => {
    if (!calls.answer(number)) return false
    markCalling()
    return true
  }

  const scene = (): LampScene => ({ open: numbers(), shown: shown.number, calling: calls.numbers, callingSince: calls.since })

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

  const openAt = (number: number): void => {
    const { shell, folder } = shown
    const channel = connect(number, shell)
    open = [...open, channel].sort((one, other) => one.number - other.number)
    switchTo(channel)
    void channel.start({ ...size(), ...(folder === null ? {} : { cwd: folder }) })
  }

  function end(channel: OpenChannel, exitCode: number): void {
    if (isOver || !open.includes(channel)) return
    channel.hangUp()
    answer(channel.number)
    if (open.length === 1) {
      isOver = true
      onChange()
      onEmpty(exitCode)
      return
    }
    open = open.filter((other) => other !== channel)
    const neighbour = find(nearest(numbers(), channel.number))
    if (channel === shown && neighbour !== undefined) putInFront(neighbour)
    channel.dispose()
    onChange()
  }

  return {
    get shown() {
      return shown
    },
    get open() {
      return open
    },
    get calling() {
      return calls.numbers
    },
    get calls() {
      return calls.raised
    },
    async start() {
      shown.resize(size())
      shown.setShown(true, isSeen(shown))
      onShown(shown, null)
      await shown.start(size())
    },
    openNew() {
      const number = lowestFree(numbers())
      if (isOver || number === null) return false
      openAt(number)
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
      if (channel !== undefined) end(channel, 0)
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
      const current = channelLamps(scene(), t, reducedMotion)
      const isSame = lamps?.active === current.active && lamps.lamps.every((light, index) => light === current.lamps[index])
      if (!isSame) lamps = current
      return lamps ?? current
    },
    nextChange: (t, reducedMotion) => Math.min(nextBlink(scene(), t, reducedMotion), calls.nextLook(t)),
  }
}
