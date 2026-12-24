import type { RetroTermBridge } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import { createAudioEngine } from '../audio'
import { mountControls } from '../chassis/controls'
import { STEADY_SIGNAL, type LedState } from '../contracts/signal'
import { createEffectsDirector, createOsd } from '../effects'
import { curvatureFor } from '../gpu/frame-uniforms'
import { GpuUnavailableError } from '../gpu/gpu-device'
import { createRenderer } from '../gpu/renderer'
import { createMirror, TerminalSession } from '../terminal'
import { createBootScreen, type BootScreen } from './boot-screen'
import { createBrowserClock, watchMedia, watchPixelRatio } from './browser'
import { createCommands } from './commands'
import { createDisplay } from './display'
import { createEchoMeter } from './echo-meter'
import { createFrameLoop } from './frame-loop'
import { createLifecycle } from './lifecycle'
import { createMessage } from './message'
import { createMirrorFeed } from './mirror-feed'
import { findPage } from './page'
import { createPainter } from './painter'
import { createSeededRandom } from './random'
import { settingNotice } from './setting-notice'
import { createSettingsStore } from './settings-store'
import { afterExit, exitNotice, noShellNotice } from './shell-exit'
import { createShellLink } from './shell-link'
import { createStatus } from './status'
import { listenToUser } from './user-input'
import { nextView, type View } from './view'

/** Highlights may be this much brighter than SDR white where the display can do it; text stays about white. */
const HDR_HEADROOM = 1.5
/** Look again this soon while something is due that no event will announce. */
const POLL_SECONDS = 0.05
/** The shell never got going: power off, fault on. */
const FAILED_LEDS: LedState = { power: 0, activity: 0, fault: 1 }

/**
 * Puts all parts together: events change the state, and `tick` turns the state into a picture.
 * The app lives as long as its window, so nothing here is ever taken apart.
 */
export async function startApp(window: Window, bridge: RetroTermBridge): Promise<void> {
  const { document } = window
  const page = findPage(document)
  const clock = createBrowserClock(window)
  const [info, stored] = await Promise.all([bridge.app.info(), bridge.settings.get()])
  const { wake } = createFrameLoop({ clock, paused: () => document.hidden && !info.e2e, tick: (t) => tick(t) })
  const quit = (): void => { bridge.window.command('close') }

  const measure = (previous: View | null, { fontSize }: Settings): View =>
    nextView(previous, { width: window.innerWidth, height: window.innerHeight }, window.devicePixelRatio, fontSize)
  let view = measure(null, stored)
  let signal = STEADY_SIGNAL
  let shellName = 'The shell'
  let shellStartedAt = 0
  let boot: { readonly screen: BootScreen; readonly startedAt: number } | null = null

  const reducedMotion = watchMedia(window, '(prefers-reduced-motion: reduce)', wake)
  const highDynamicRange = watchMedia(window, '(dynamic-range: high)', wake)
  const settings = createSettingsStore({ initial: stored, save: (patch) => bridge.settings.set(patch), onChange: onSettings })
  const director = createEffectsDirector({ reducedMotion: () => reducedMotion.matches, random: info.e2e ? createSeededRandom(1) : Math.random })
  const session = new TerminalSession({ cols: view.metrics.cols, rows: view.metrics.rows, now: clock.now, mayFlash: director.mayTextFlash })
  const osd = createOsd()
  const audio = createAudioEngine()
  const mirror = createMirrorFeed(createMirror(page.mirror))
  const echo = createEchoMeter()

  const display = createDisplay({
    create: () => (info.simulateNoGpu ? Promise.reject(new GpuUnavailableError('No GPU adapter found')) : createRenderer(page.canvas, view, { still: info.e2e })),
    now: clock.now,
    later: clock.later,
    onReady: () => {
      status.setGpuError(null)
      if (document.activeElement === document.body) page.focusInput()
      wake()
    },
    onError: (reason) => { status.setGpuError(reason) },
  })
  const painter = createPainter(() => display.device)
  const status = createStatus({ setPageState: page.setState, message: createMessage(page.message), retry: () => void display.start(), quit })

  const lifecycle = createLifecycle({
    now: clock.now,
    later: clock.later,
    tube: director,
    close: quit,
    onState: (state) => {
      boot?.screen.session.dispose()
      boot = null
      if (state === 'powering-off') {
        session.sync()
        mirror.flush(session)
        audio.powerDown()
      }
      status.setState(state)
      wake()
    },
  })

  const link = createShellLink({
    pty: bridge.pty,
    session,
    onOutput: (chars) => {
      echo.arrived(performance.now())
      director.activity(clock.now(), chars)
    },
    onParsed: () => {
      echo.parsed()
      wake()
    },
    onExit: (exitCode) => {
      if (afterExit(exitCode, clock.now() - shellStartedAt) === 'wait') failShell(exitNotice(shellName, exitCode))
      else lifecycle.shellEnded('close')
    },
  })

  const controls = mountControls(document.body, {
    onKnob: (id, value) => { settings.set({ [id]: value }) },
    onPhosphor: (phosphor) => { settings.set({ phosphor }) },
    onSound: (sound) => { settings.set({ sound }) },
    onRelease: page.focusInput,
  })
  const command = createCommands({
    settings, session, clipboard: bridge.clipboard, dpr: () => view.dpr, focusControls: () => { controls.focusFirst() },
  })
  const user = listenToUser({
    window,
    page,
    session,
    geometry: () => ({ layout: view.layout, metrics: view.metrics, curvature: curvatureFor(settings.current.effects) }),
    onTyped: () => {
      lifecycle.keyPressed()
      audio.keyClick()
    },
    onPaste: () => { command('paste') },
    onEvent: wake,
  })

  session.onBell(() => {
    director.bell(clock.now())
    audio.bell()
  })
  session.onTitle((title) => { document.title = title === '' ? shellName : title })
  session.onCommandStart(() => { director.commandStarted(clock.now()) })
  session.onCommandFinished((exitCode) => { director.commandFinished(clock.now(), exitCode) })
  bridge.settings.onChange((changed) => { settings.receive(changed) })
  bridge.menu.onCommand((name) => {
    command(name)
    wake()
  })
  window.addEventListener('resize', fitView)
  watchPixelRatio(window, fitView)
  document.addEventListener('visibilitychange', wake)

  function onSettings(next: Settings, previous: Settings): void {
    const notice = settingNotice(next, previous)
    if (notice !== null) osd.show(notice.label, notice.value, clock.now())
    if (next.phosphor !== previous.phosphor) {
      director.phosphorChanged(clock.now())
      audio.relay()
    }
    applySettings(next)
    wake()
  }

  function applySettings(next: Settings): void {
    page.setSettings(next)
    session.setPhosphor(next.phosphor)
    void audio.setEnabled(next.sound)
    fitView()
  }

  function fitView(): void {
    const next = measure(view, settings.current)
    if (next === view) return
    view = next
    const { cols, rows } = view.metrics
    session.resize(cols, rows)
    boot?.screen.session.resize(cols, rows)
    link.resize(cols, rows)
    page.placeSurface(view.layout.screen)
    wake()
  }

  async function startShell(): Promise<void> {
    shellStartedAt = clock.now()
    try {
      const { shell } = await link.start({ cols: view.metrics.cols, rows: view.metrics.rows })
      shellName = shell
      document.title = shell
    } catch (error) {
      failShell(noShellNotice(error))
    }
  }

  function failShell(notice: string): void {
    session.write(`\r\n\x1b[1m${notice}\x1b[0m\r\n`, wake)
    lifecycle.shellEnded('wait')
    status.setShellNotice(notice)
  }

  function powerOn(): void {
    if (settings.current.bootSequence && !info.skipBoot) {
      const { cols, rows } = view.metrics
      const facts = { version: info.version, shell: shellName, cols, rows, gpu: `${page.canvas.height} LINES` }
      boot = { screen: createBootScreen(facts, { now: clock.now, mayFlash: director.mayTextFlash, onParsed: wake }), startedAt: clock.now() }
    }
    audio.relay()
    lifecycle.powerOn(boot?.screen.duration ?? 0)
    wake()
  }

  /** One look at the state: updates the page, draws if that makes a difference, and says when to look again. */
  function tick(t: number): number {
    if (boot !== null) boot.screen.advance(t - boot.startedAt)
    const shown = boot?.screen.session ?? session
    shown.sync()
    const leds = lifecycle.hasFailed ? FAILED_LEDS : director.leds(t)
    controls.update(view.layout, settings.current, leds)
    const notice = osd.text(t)
    page.setOsd(notice)
    signal = director.signal(t, settings.current)
    const { drawn, next } = painter.paint({
      input: {
        time: t,
        grid: osd.apply(shown.grid, t),
        cursor: shown.cursor,
        settings: settings.current,
        signal,
        leds,
        controls: controls.visuals,
        reducedMotion: reducedMotion.matches,
      },
      view,
      // Pictures taken by tests are SDR and would cut off anything brighter.
      headroom: highDynamicRange.matches && !info.e2e ? HDR_HEADROOM : 1,
      animating: boot !== null || director.isAnimating(t),
    })
    echo.frame(performance.now(), drawn)
    const mirrorNext = boot === null ? mirror.update(session, t) : Number.POSITIVE_INFINITY
    const mustPoll = notice !== '' || shown.pending || user.pointerIsDown
    return Math.min(next, mirrorNext, mustPoll ? t + POLL_SECONDS : Number.POSITIVE_INFINITY)
  }

  if (info.e2e) {
    window.retroTermTest = {
      stats: () => ({
        ...director.stats(),
        frames: painter.frames,
        audioContexts: audio.contextsCreated,
        inputLatency: [...user.latency],
        echoLatency: [...echo.values],
        metrics: view.metrics,
        layout: view.layout,
        curvature: curvatureFor(settings.current.effects),
        signal,
      }),
      loseGpuDevice: () => display.device?.loseDevice(),
    }
  }

  page.placeSurface(view.layout.screen)
  page.focusInput()
  applySettings(settings.current)
  await Promise.all([startShell(), display.start()])
  powerOn()
}
