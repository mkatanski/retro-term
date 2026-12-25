import type { AppInfo, RetroTermBridge, WindowPlace } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import { createAudioEngine } from '../audio'
import { mountControls } from '../chassis/controls'
import { ONE_CHANNEL, STEADY_SIGNAL, type ChannelState } from '../contracts/signal'
import type { ScreenKind } from '../contracts/test-api'
import { createEffectsDirector, createOsd } from '../effects'
import { curvatureFor, sagFor } from '../gpu/frame-uniforms'
import { GpuUnavailableError } from '../gpu/gpu-device'
import { createRenderer } from '../gpu/renderer'
import type { ScreenGeometry } from '../input'
import { createSettingsPanel } from '../panel'
import { createMirror } from '../terminal'
import { createBootScreen, type BootScreen } from './boot-screen'
import { createBrowserClock, watchMedia, watchPixelRatio } from './browser'
import { createChannels, failedLeds } from './channels'
import { createCommands } from './commands'
import { createDisplay } from './display'
import { createEchoMeter } from './echo-meter'
import { createFrameLoop } from './frame-loop'
import { createHeldKeys } from './held-keys'
import { createLatestOnly } from './latest-only'
import { createLifecycle, type AppState } from './lifecycle'
import { createMessage } from './message'
import { createMirrorFeed } from './mirror-feed'
import { findPage } from './page'
import { createPainter } from './painter'
import { createRadarScreen } from './radar-screen'
import { createSeededRandom } from './random'
import { createScreenPictures } from './screen-pictures'
import { createScreens, type Cover } from './screens'
import { createSettingsEffects } from './settings-effects'
import { createSettingsStore } from './settings-store'
import { createStatus } from './status'
import { createTestApi, type LastTick } from './test-api'
import { createTuner } from './tuner'
import { listenToUser } from './user-input'
import { nextView, type View } from './view'

/** Highlights may be this much brighter than SDR white where the display can do it; text stays about white. */
const HDR_HEADROOM = 1.5
/** Look again this soon while something is due that no event will announce. */
const POLL_SECONDS = 0.05
/** Between two titles of the window, each of which goes through the whole browser: a program may set thousands a second. */
const TITLE_PAUSE = 0.1

/** Lamps go out with the monitor. */
const lampsAt = ({ active, lamps }: ChannelState, power: number): ChannelState =>
  ({ active, lamps: power === 1 ? lamps : lamps.map((light) => light * power) })

/**
 * Puts all parts together: events change the state, and `tick` turns the state into a picture.
 * The app lives as long as its window, so nothing here is ever taken apart.
 */
export async function startApp(window: Window, bridge: RetroTermBridge): Promise<void> {
  const [info, stored] = await Promise.all([bridge.app.info(), bridge.settings.get()])
  assemble(window, bridge, info, stored)
}

function assemble(window: Window, bridge: RetroTermBridge, info: AppInfo, stored: Settings): void {
  const { document } = window
  const page = findPage(document)
  const clock = createBrowserClock(window)
  const { now, later } = clock
  const { wake } = createFrameLoop({ clock, paused: () => document.hidden && !info.e2e, tick: (t) => tick(t) })
  const quit = (): void => { bridge.window.command('close') }
  const measure = (previous: View | null, { fontSize }: Settings): View =>
    nextView(previous, { width: window.innerWidth, height: window.innerHeight }, window.devicePixelRatio, fontSize)

  let view = measure(null, stored)
  let boot: { readonly screen: BootScreen; readonly startedAt: number } | null = null
  let place: WindowPlace = { x: 0, y: 0 }
  /** False once there is no hope for one. */
  let hasPicture = true
  /** When the user last did something. */
  let presentAt = now()
  let last: LastTick = { picture: { images: [], metrics: view.metrics }, channels: ONE_CHANNEL, signal: STEADY_SIGNAL }

  const reducedMotion = watchMedia(window, '(prefers-reduced-motion: reduce)', wake)
  const highDynamicRange = watchMedia(window, '(dynamic-range: high)', wake)
  const settings = createSettingsStore({
    initial: stored,
    save: (patch) => bridge.settings.set(patch),
    onChange: (next, previous, by) => {
      effects.changed(next, previous, by)
      wake()
    },
  })
  const director = createEffectsDirector({ reducedMotion: () => reducedMotion.matches, random: info.e2e ? createSeededRandom(1) : Math.random })
  const audio = createAudioEngine()
  const osd = createOsd()
  const mirror = createMirrorFeed(createMirror(page.mirror))
  const echo = createEchoMeter()
  const keys = createHeldKeys()

  // --- The tube ---

  const geometry = (): ScreenGeometry => {
    const { effects: level } = settings.current
    return { layout: view.layout, metrics: view.metrics, curvature: curvatureFor(level), sag: sagFor(level, last.signal.load) }
  }
  const display = createDisplay({
    create: () => (info.simulateNoGpu ? Promise.reject(new GpuUnavailableError('No GPU adapter found')) : createRenderer(page.canvas, view, { still: info.e2e })),
    now,
    later,
    onReady: () => {
      hasPicture = true
      status.setGpuError(null)
      if (document.activeElement === document.body) focusShown()
      wake()
    },
    onError: (reason) => {
      // What has to be said now takes the whole window and the keyboard.
      hasPicture = false
      screens.uncover()
      status.setGpuError(reason)
    },
  })
  const painter = createPainter(() => display.device)
  const status = createStatus({ setPageState: page.setState, message: createMessage(page.message), retry: () => void display.start(), quit })
  const lifecycle = createLifecycle({ now, later, tube: director, close: quit, onState: enter })
  const screens = createScreens({
    mayCover,
    skipBoot: lifecycle.skipBoot,
    onChange: changeScreen,
  })

  // --- What it can show ---

  const bank = createChannels({
    bridge, now, wake, settings, screens, lifecycle, mirror, status, director, audio, osd, echo, keys,
    page: { setChannel: page.setChannel, setTitle: createLatestOnly({ clock, pause: TITLE_PAUSE, write: page.setTitle }) },
    view: () => view,
    hasFocus: () => document.hasFocus(),
    attach: (session) => { user.attach(session) },
    onOutput: () => { radar.touched(now()) },
  })
  const radar = createRadarScreen({
    system: bridge.system, now, wake, idleMinutes: () => settings.current.idleMinutes, setSummary: (text) => { page.setRadar(text) },
  })
  const panel = createSettingsPanel({
    root: document.body,
    settings: {
      get current() { return settings.current },
      set: (patch) => { settings.set(patch, 'panel') },
    },
    run: (action) => {
      if (action === 'degauss') degauss()
      else {
        keys.drop()
        if (action === 'radar') screens.cover('radar')
        else tuner.answer()
      }
    },
    captureShortcut: (on) => { bridge.shortcuts.capture(on) },
    copy: (text) => {
      bridge.clipboard.writeText(text).catch((error: unknown) => { console.warn('The clipboard could not be used', error) })
    },
    facts: () => ({
      version: info.version, electron: info.electron, chrome: info.chrome,
      gpu: display.device?.gpu ?? '', shell: bank.shown.shell, openChannels: bank.open.length,
      runningChannels: bank.open.filter(({ state }) => state !== 'failed').length, calling: bank.calling,
      startedAt: 0, terminal: view.metrics, notice: osd.text(now()),
    }),
    load: () => effects.load,
    geometry,
    reducedMotion: () => reducedMotion.matches,
    onClose: () => {
      // Held a little too long, the key that closes them would go on into the shell.
      keys.drop()
      screens.uncover()
    },
    onChange: wake,
    now,
  })
  const effects = createSettingsEffects({ now, page, channels: () => bank.open, director, audio, osd, panel, fitView })
  const pictureOf = createScreenPictures({
    bootSession: () => boot?.screen.session ?? null,
    channel: () => bank.shown,
    panel,
    radar,
    view: () => view,
    settings: () => settings.current,
    reducedMotion: () => reducedMotion.matches,
    presentAt: () => presentAt,
  })

  // --- Who works it ---

  const tuner = createTuner({
    bank, screens, skipBoot: lifecycle.skipBoot, now, isRepeating: () => keys.isRepeating, onFull: () => { osd.notice('ALL CHANNELS IN USE', now()) },
  })
  const controls = mountControls(document.body, {
    onKnob: (id, value) => { settings.set({ [id]: value }) },
    onPhosphor: (phosphor) => { settings.set({ phosphor }) },
    onSound: (sound) => { settings.set({ sound }) },
    onChannel: tuner.show,
    onChannelStep: tuner.step,
    onSettings: () => { screens.toggle('settings') },
    onRelease: (by) => {
      if (by === 'key') keys.drop()
      focusShown()
    },
  })
  const command = createCommands({
    settings, tuner, screens, clipboard: bridge.clipboard, degauss,
    terminal: () => bank.shown.session,
    dpr: () => view.dpr,
    focusControls: () => { controls.focusFirst() },
    isRepeating: () => keys.isRepeating,
  })
  const user = listenToUser({
    window, page, keys, geometry, focusShown,
    shown: () => screens.shown,
    shortcuts: () => settings.current.shortcuts,
    onPresence: () => {
      presentAt = now()
      radar.touched(presentAt)
      bank.seen(presentAt)
    },
    onWake: screens.uncover,
    onTyped: () => {
      lifecycle.skipBoot()
      audio.keyClick()
    },
    onPanelKey: () => { audio.keyClick() },
    onPaste: () => { command('paste') },
    onEvent: wake,
  })

  bridge.settings.onChange(settings.receive)
  bridge.menu.onCommand((name) => {
    // Chosen with the mouse, it is the only sign that somebody is there.
    radar.touched(now())
    command(name)
    wake()
  })
  bridge.system.onLoad((load) => {
    effects.loaded(load, settings.current)
    wake()
  })
  bridge.window.onPlace((next) => {
    place = next
    wake()
  })
  bridge.window.onLowered(() => {
    // Whoever calls the monitor wants to type, and the first letter must not be spent on the radar.
    radar.touched(now())
    if (screens.shown === 'radar') screens.uncover()
  })
  bridge.shortcuts.onDropDownState((state) => { panel.setDropDownState(state) })
  void bridge.shortcuts.dropDownState().then((state) => { panel.setDropDownState(state) })
  window.addEventListener('resize', fitView)
  watchPixelRatio(window, fitView)
  document.addEventListener('visibilitychange', () => {
    // Whoever brings the window back is there.
    if (!document.hidden) radar.touched(now())
    wake()
  })

  function mayCover(cover: Cover): boolean {
    // The channel says why its shell could not start.
    return hasPicture && !lifecycle.isEnding && (cover !== 'radar' || bank.shown.state !== 'failed')
  }

  /** Whatever is on the screen gets the keyboard. */
  function focusShown(): void {
    if (screens.shown === 'settings') panel.open(now())
    else if (screens.shown === 'radar') page.radar.focus({ preventScroll: true })
    else page.focusInput()
  }

  /** The one place where the tube changes hands: first the old screen lets go of the keyboard, then the new one takes it. */
  function changeScreen(shown: ScreenKind, previous: ScreenKind): void {
    const t = now()
    const isCovered = shown !== 'terminal'
    user.setCovered(isCovered)
    if (previous === 'settings') panel.close(t)
    if (previous === 'radar') radar.hide()
    if (shown === 'radar') radar.show()
    if (!isCovered) page.setScreen(shown)
    if (previous !== 'boot') {
      focusShown()
      director.screenChanged(t)
    }
    if (isCovered) page.setScreen(shown)
    wake()
  }

  function enter(state: AppState): void {
    boot?.screen.session.dispose()
    boot = null
    status.setState(state)
    if (state === 'running') screens.ready()
    if (state === 'powering-off') {
      bank.shown.session.sync()
      mirror.flush(bank.shown.session)
      audio.powerDown()
    }
    wake()
  }

  function degauss(): void {
    const t = now()
    if (director.degauss(t)) audio.thump()
    else osd.notice('COIL IS HOT', t)
    wake()
  }

  function fitView(): void {
    const next = measure(view, settings.current)
    if (next === view) return
    view = next
    showView()
  }

  function showView(): void {
    const { cols, rows } = view.metrics
    bank.resize({ cols, rows })
    boot?.screen.session.resize(cols, rows)
    panel.setView(view.layout, view.dpr)
    page.placeSurface(view.layout.screen)
    wake()
  }

  function powerOn(): void {
    if (settings.current.bootSequence && !info.skipBoot) {
      const { cols, rows } = view.metrics
      const facts = { version: info.version, shell: bank.shown.shell, cols, rows, gpu: `${page.canvas.height} LINES` }
      boot = { screen: createBootScreen(facts, { now, mayFlash: director.mayTextFlash, onParsed: wake }), startedAt: now() }
    }
    audio.relay()
    lifecycle.powerOn(boot?.screen.duration ?? 0)
    wake()
  }

  /** Turns on the radar when nobody has been there for a while (RADAR-01), and says when to look again. */
  function watchIdleTime(t: number): number {
    if (screens.shown !== 'terminal' || bank.shown.state !== 'running' || !mayCover('radar')) return Number.POSITIVE_INFINITY
    if (bank.shown.images.isAnimating(t)) radar.touched(t)
    if (!radar.isIdle(t)) return radar.dueAt(t)
    screens.cover('radar')
    return Number.POSITIVE_INFINITY
  }

  /** One look at the state: updates the page, draws if that makes a difference, and says when to look again. */
  function tick(t: number): number {
    if (boot !== null) boot.screen.advance(t - boot.startedAt)
    const idleNext = watchIdleTime(t)
    const { shown } = screens
    const picture = pictureOf(shown, t)
    const channels = bank.lamps(t, reducedMotion.matches)
    const leds = bank.shown.state === 'failed' ? failedLeds(director.leds(t)) : director.leds(t)
    controls.update(view.layout, settings.current, leds, channels, { calling: bank.calling, settingsOpen: shown === 'settings' })
    const notice = osd.text(t)
    // The settings have a line of their own for it.
    const hasOsd = shown !== 'settings'
    page.setOsd(hasOsd ? notice : '')
    const signal = director.signal(t, settings.current)
    last = { picture, channels, signal }

    const { visuals } = controls
    const { drawn, next } = painter.paint({
      input: {
        time: t,
        grid: hasOsd ? osd.apply(picture.grid, picture.cursor, t) : picture.grid,
        cursor: picture.cursor,
        vectors: picture.vectors,
        images: picture.images,
        settings: settings.current,
        signal,
        leds,
        channels: lampsAt(channels, leds.power),
        controls: { ...visuals, highlighted: visuals.highlighted ?? picture.highlighted },
        place,
        reducedMotion: reducedMotion.matches,
      },
      view: { layout: view.layout, dpr: view.dpr, fontSize: picture.fontSize },
      // Pictures taken by tests are SDR and would cut off anything brighter.
      headroom: highDynamicRange.matches && !info.e2e ? HDR_HEADROOM : 1,
      animating: picture.animating || director.isAnimating(t),
      calm: picture.calm,
    })
    echo.frame(performance.now(), drawn)
    if (drawn && shown === 'radar') radar.painted()

    const mirrorNext = shown === 'terminal' ? mirror.update(bank.shown.session, t) : Number.POSITIVE_INFINITY
    const mustPoll = notice !== '' || picture.pending || user.pointerIsDown
    return Math.min(
      next, picture.next, mirrorNext, idleNext, director.nextChange(t), bank.nextChange(t, reducedMotion.matches),
      mustPoll ? t + POLL_SECONDS : Number.POSITIVE_INFINITY,
    )
  }

  if (info.e2e) {
    window.retroTermTest = createTestApi({
      last: () => last,
      shown: () => screens.shown,
      view: () => view,
      settings: () => settings.current,
      renderer: () => display.device,
      director, bank, painter, audio, user, echo, radar, wake,
    })
  }

  effects.begin(settings.current)
  showView()
  page.focusInput()
  void Promise.all([bank.start(), display.start()]).then(powerOn)
}
