import type { RestoredChannels, RetroTermBridge } from '@shared/ipc'
import type { AudioEngine } from '../audio'
import { createChannelBank, type Channel, type ChannelBank } from '../channels'
import type { GridMetrics } from '../contracts/render'
import type { LedState } from '../contracts/signal'
import type { EffectsDirector, Osd } from '../effects'
import { createComposer, createImageLayer, createImageStore, createLightMeter, createPictureFiles, type ImageLayer } from '../images'
import { QUARTER_FIELD } from '../scene'
import { TerminalSession, type StreamListener } from '../terminal'
import { createChannelMemory } from './channel-memory'
import { CLOSED_NOTICE_SECONDS, closedNotice } from './closed-notice'
import type { EchoMeter } from './echo-meter'
import type { LoopClock } from './frame-loop'
import type { HeldKeys } from './held-keys'
import type { Lifecycle } from './lifecycle'
import type { MirrorFeed } from './mirror-feed'
import type { Page } from './page'
import type { Screens } from './screens'
import type { SettingsStore } from './settings-store'
import type { Status } from './status'

/** Memory for the decoded pictures of all channels together (IMG-05). */
const PICTURE_BYTES = 256 * 1024 * 1024

export interface ChannelsOptions {
  readonly bridge: Pick<RetroTermBridge, 'pty' | 'app' | 'channels' | 'files'>
  readonly clock: Pick<LoopClock, 'now' | 'later'>
  /** The channels from before the restart (APP-17). */
  readonly restored: RestoredChannels | null
  readonly wake: () => void
  /** Of the terminal on the screen, with the pixels of its display. */
  readonly view: () => { readonly metrics: GridMetrics; readonly dpr: number }
  readonly settings: Pick<SettingsStore, 'current'>
  readonly screens: Pick<Screens, 'shown' | 'uncover'>
  readonly lifecycle: Pick<Lifecycle, 'skipBoot' | 'powerOff'>
  readonly page: Pick<Page, 'setChannel' | 'setTitle'>
  readonly mirror: Pick<MirrorFeed, 'flush'>
  readonly status: Pick<Status, 'setShellNotice'>
  readonly director: Pick<EffectsDirector, 'mayTextFlash' | 'mayChange' | 'activity' | 'bell' | 'commandStarted' | 'commandFinished' | 'channelShown' | 'calls'>
  readonly audio: Pick<AudioEngine, 'relay' | 'bell' | 'chime'>
  readonly osd: Pick<Osd, 'notice'>
  readonly echo: Pick<EchoMeter, 'arrived' | 'parsed'>
  readonly keys: Pick<HeldKeys, 'drop'>
  /** Main can read pictures out of shared memory (IMG-12). */
  readonly hasSharedMemory: boolean
  /** The window has the keyboard. */
  readonly hasFocus: () => boolean
  /** The keys and the mouse belong to this terminal now, once nothing covers it. */
  readonly attach: (session: TerminalSession) => void
  /** Output has arrived in the channel shown. */
  readonly onOutput: () => void
  /** The progress of the channel shown is another one, or another channel is shown (TERM-15). */
  readonly onProgress: () => void
  /** A program of any channel wants this on the clipboard: see decodeClipboard(). */
  readonly onCopy: (channel: Channel, encoded: string) => void
  /** The screen of a channel may be another one, on the tube or not (docs/PRD-remote.md, 4.5). */
  readonly onTouched: (channel: Channel) => void
  /** What programs say to the monitor through their terminal (docs/PRD-remote.md). */
  readonly stream: (channel: Channel) => StreamListener
}

/** Lets input, output and frames go first. */
const rest = async (): Promise<void> => { await scheduler.postTask(() => undefined) }

/** The shell never got going: power off, fault on. */
export const failedLeds = ({ call }: LedState): LedState => ({ power: 0, activity: 0, fault: 1, call })

/**
 * Connects the channels with the one monitor they share. All of them go on parsing; only the one shown has the
 * screen, the title, the mirror, the lamps and the bell.
 */
export function createChannels(options: ChannelsOptions): ChannelBank {
  const { bridge, clock, wake, view, settings, screens, lifecycle, page, mirror, status, director, audio, osd, echo, keys } = options
  const { now, later } = clock
  const store = createImageStore({ maxBytes: PICTURE_BYTES })
  const films = { compose: createComposer(), measure: createLightMeter(), rest, mayChange: director.mayChange }
  /** Its shell never got going, and the user has been told. */
  let failed: Channel | null = null
  let calling = 0

  const isInView = (channel: Channel): boolean => channel === bank.shown && (screens.shown === 'terminal' || screens.shown === 'boot')

  const create = (): { readonly session: TerminalSession; readonly images: ImageLayer } => {
    const { cols, rows } = view().metrics
    const session = new TerminalSession({
      cols, rows, scrollback: settings.current.historyLines, now,
      mayFlash: director.mayTextFlash,
      recoloring: {
        mayChange: director.mayChange,
        freeCells: () => {
          const { cellWidth, cellHeight } = view().metrics
          return QUARTER_FIELD / (cellWidth * cellHeight)
        },
      },
    })
    session.setPhosphor(settings.current.phosphor)
    const images = createImageLayer({
      store,
      engine: session.engine,
      cell: () => {
        const { metrics, dpr } = view()
        return { width: metrics.cellWidth, height: metrics.cellHeight, dpr }
      },
      now,
      reply: (data) => { session.send(data) },
      onChange: wake,
      ...films,
      // Each channel has its own patience with files: one does not wear out that of the others.
      files: createPictureFiles({
        isOn: () => settings.current.pictureFiles, hasMemory: options.hasSharedMemory, read: (request) => bridge.files.readPicture(request), now,
        wait: (seconds) => new Promise((resolve) => { setTimeout(resolve, seconds * 1000) }),
      }),
    })
    return { session, images }
  }

  /** A failed shell tells its reason on the screen: nothing may stand in front of it (SHELL-06). */
  const showFailure = (channel: Channel): void => {
    const hasFailed = channel.state === 'failed'
    status.setShellNotice(hasFailed ? channel.notice : null)
    if (!hasFailed || channel === failed) return
    failed = channel
    lifecycle.skipBoot()
    screens.uncover()
  }

  const onShown = (channel: Channel, previous: Channel | null): void => {
    options.attach(channel.session)
    page.setChannel(channel.number)
    page.setTitle(channel.title)
    options.onProgress()
    channel.session.comeUp()
    channel.session.sync()
    mirror.flush(channel.session)
    showFailure(channel)
    if (previous !== null) {
      const t = now()
      director.channelShown(t, channel.fault)
      osd.notice(`CHANNEL ${channel.number}`, t)
      audio.relay()
      if (!bank.open.includes(previous)) {
        // The key that has ended its shell may still be down.
        keys.drop()
        screens.uncover()
      }
    }
    wake()
  }

  const memory = createChannelMemory({ clock, bank: () => bank, remember: (channels) => { bridge.channels.remember(channels) } })
  const bank: ChannelBank = createChannelBank({
    pty: bridge.pty,
    restored: options.restored,
    size: () => {
      const { cols, rows } = view().metrics
      return { cols, rows }
    },
    create,
    now,
    later,
    callSettings: () => settings.current,
    isSeen: (channel) => isInView(channel) && options.hasFocus(),
    onShown,
    onOutput: (channel, chars) => {
      if (channel !== bank.shown) return
      if (isInView(channel)) echo.arrived(performance.now())
      director.activity(now(), chars)
      options.onOutput()
    },
    onParsed: (channel) => {
      memory.look()
      if (channel !== bank.shown) return
      echo.parsed()
      wake()
    },
    onTitle: (channel) => {
      if (channel === bank.shown) page.setTitle(channel.title)
    },
    onBell: (channel) => {
      if (channel !== bank.shown) return
      director.bell(now())
      audio.bell()
      wake()
    },
    onCopy: options.onCopy,
    onTouched: options.onTouched,
    stream: options.stream,
    onCommand: (channel, exitCode) => {
      if (channel !== bank.shown) return
      if (exitCode === null) director.commandStarted(now())
      else director.commandFinished(now(), exitCode)
    },
    onCall: () => { audio.chime() },
    onProgress: (channel) => {
      if (channel === bank.shown) options.onProgress()
      wake()
    },
    onChange: () => {
      memory.changed()
      showFailure(bank.shown)
      if (bank.calling.length !== calling) {
        calling = bank.calling.length
        director.calls(calling)
        bridge.app.setCallsWaiting(calling)
      }
      wake()
    },
    onClosed: ({ number }) => { osd.notice(closedNotice(bank.shown.number, number, settings.current.shortcuts), now(), CLOSED_NOTICE_SECONDS) },
    onEmpty: () => {
      memory.forget()
      keys.drop()
      screens.uncover()
      lifecycle.powerOff()
    },
  })
  return bank
}
