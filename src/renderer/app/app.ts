import { isMenuCommand, type MenuCommand } from '@shared/commands'
import { WINDOW_COMMANDS, type AppInfo, type RestoredChannels, type RetroTermBridge, type WindowPlace } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import { createPrograms } from '../api'
import { createAudioEngine } from '../audio'
import type { Channel } from '../channels'
import { mountControls } from '../chassis/controls'
import { formOf, isThere, type ChassisForm, type ChassisLayout } from '../chassis/layout'
import type { CursorState } from '../contracts/cell-grid'
import { ONE_CHANNEL, STEADY_SIGNAL, type ChannelState } from '../contracts/signal'
import type { ScreenKind } from '../contracts/test-api'
import { createEffectsDirector, createOsd } from '../effects'
import { createFind } from '../find'
import { curvatureFor, sagFor } from '../gpu/frame-uniforms'
import { GpuUnavailableError } from '../gpu/gpu-device'
import { createRenderer } from '../gpu/renderer'
import { listenForFiles, type ScreenGeometry } from '../input'
import { createLookUp } from '../look-up'
import { createPalette } from '../palette'
import { createSettingsPanel } from '../panel'
import { createPartWatch, frameOf } from '../parts'
import { createRemote, holderLines, holderText } from '../remote'
import { createStage } from '../scene'
import { createAnnouncer, createMirror } from '../terminal'
import { createAwaitedForm } from './awaited-form'
import { createBootScreen, type BootScreen } from './boot-screen'
import { createBrowserClock, watchMedia, watchPixelRatio } from './browser'
import { createCallNotice } from './call-notice'
import { createChannelCloser } from './channel-closer'
import { createChannels, failedLeds } from './channels'
import { createButtonBoard } from './buttons'
import { createCommands } from './commands'
import { idleWith } from './deed-use'
import { createDisplay } from './display'
import { createDockFeed } from './dock-feed'
import { createDrawer } from './drawer'
import { typePaths } from './dropped-files'
import { createEchoMeter } from './echo-meter'
import { createFrameLoop } from './frame-loop'
import { createHeldKeys } from './held-keys'
import { createHistoryFitter } from './history-fitter'
import { createLatestOnly } from './latest-only'
import { createLifecycle, type AppState } from './lifecycle'
import { createLiveSettings } from './live-settings'
import { createLinks } from './links'
import { createMessage } from './message'
import { createMirrorFeed } from './mirror-feed'
import { findPage } from './page'
import { createPainter } from './painter'
import { createPasteGuard } from './paste-guard'
import { createPhosphorDial } from './phosphor-dial'
import { createProgramClipboard } from './program-clipboard'
import { createProgramLink } from './program-link'
import { createRadarScreen } from './radar-screen'
import { createSeededRandom } from './random'
import { createRepeatLimit } from './repeat-limit'
import { createScreenPictures, type ScreenPicture } from './screen-pictures'
import { createScreens, type Cover } from './screens'
import { createScripted } from './scripted'
import { createSecureInput } from './secure-input'
import { createSecureSign } from './secure-sign'
import { createSelectionKey } from './selection-key'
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
/** A name takes longer to read than what a knob says. */
const HOLDER_SECONDS = 4
/** Between two titles of the window, each of which goes through the whole browser: a program may set thousands a second. */
const TITLE_PAUSE = 0.1

/** Index of that lamp in the layout. */
const CALL_LAMP = 3

/** Lamps go out with the monitor. */
const lampsAt = ({ active, lamps }: ChannelState, power: number): ChannelState =>
  ({ active, lamps: power === 1 ? lamps : lamps.map((light) => light * power) })

/**
 * Puts all parts together: events change the state, and `tick` turns the state into a picture.
 * The app lives as long as its window, so nothing here is ever taken apart.
 */
export async function startApp(window: Window, bridge: RetroTermBridge): Promise<void> {
  const [info, stored, restored] = await Promise.all([bridge.app.info(), bridge.settings.get(), bridge.channels.restored()])
  assemble(window, bridge, info, stored, restored)
}

function assemble(window: Window, bridge: RetroTermBridge, info: AppInfo, stored: Settings, restored: RestoredChannels | null): void {
  const { document } = window
  const page = findPage(document)
  const clock = createBrowserClock(window)
  const { now, later } = clock
  const { wake } = createFrameLoop({ clock, paused: () => document.hidden && !info.e2e, tick: (t) => tick(t) })
  const quit = (): void => { bridge.window.command('close') }
  const measure = (previous: View | null, { fontSize }: Settings, form: ChassisForm): View =>
    nextView(previous, { width: window.innerWidth, height: window.innerHeight }, window.devicePixelRatio, fontSize, form)

  let view = measure(null, stored, formOf(stored))
  /** The window has a space of macOS to itself. One that merely fills the desktop has not (APP-15). */
  let isFullScreen = false
  let boot: { readonly screen: BootScreen; readonly startedAt: number } | null = null
  let place: WindowPlace = { x: 0, y: 0 }
  /** What the shadow of the window was made for (APP-13). */
  let shadowOf: ChassisLayout | null = null
  /** False once there is no hope for one. */
  let hasPicture = true
  /** When the user last did something. */
  let presentAt = now()
  let last: LastTick = { picture: { images: [], metrics: view.metrics }, channels: ONE_CHANNEL, signal: STEADY_SIGNAL }

  const reducedMotion = watchMedia(window, '(prefers-reduced-motion: reduce)', wake)
  const highDynamicRange = watchMedia(window, '(dynamic-range: high)', wake)
  const director = createEffectsDirector({ reducedMotion: () => reducedMotion.matches, random: info.e2e ? createSeededRandom(1) : Math.random })
  const audio = createAudioEngine()
  const osd = createOsd()
  const link = createProgramLink(bridge.api)
  const programs = createPrograms({
    now, wake, director,
    createStage: () => createStage({ mayFlash: director.mayChange }),
    channel: (session) => {
      const channel = bank.open.find(({ id }) => id === session)
      return channel === undefined ? null : { number: channel.number, cols: channel.session.grid.cols, rows: channel.session.grid.rows }
    },
    // The marks are those of the picture that is drawn, and so is the light between them.
    frameOf: (session, part) => {
      const channel = bank.open.find(({ id }) => id === session)
      return channel === undefined ? null : frameOf(channel.session.screenMarks, part)
    },
    tuned: () => bank.shown.id,
    user: () => store.current,
    cell: () => ({ width: view.metrics.cellWidth, height: view.metrics.cellHeight }),
    reducedMotion: () => reducedMotion.matches,
    screen: () => screens.shown,
    idle: {
      mayCover: () => mayCover('radar'),
      cover: () => {
        // A key that is held down has not been pressed to end it.
        keys.drop()
        screens.cover('radar')
      },
      uncover: () => {
        radar.touched(now())
        screens.uncover()
      },
    },
    degauss: switchCoilOn,
    voices: audio,
    offerOsd: osd.offer,
    setClaims: (claims) => { buttons.setClaims(claims) },
    tell: link.tell,
  })
  /** What the user has set. */
  const store = createSettingsStore({
    initial: stored,
    save: (patch) => bridge.settings.set(patch),
    onChange: (next, previous, by) => {
      settings.stored(next, previous, by)
      wake()
    },
  })
  /** What counts now. */
  const settings = createLiveSettings({
    store, now, programs, mayChange: director.mayChange,
    effects: {
      changed: (next, previous, by) => { effects.changed(next, previous, by) },
      pretendLoad: (load, current) => { effects.pretendLoad(load, current) },
    },
  })
  const form = createAwaitedForm({ wanted: () => formOf(settings.current, isFullScreen), later, onChange: fitView })
  const mirror = createMirrorFeed(createMirror(page.mirror))
  const announcer = createAnnouncer(page.announcer)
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

  const copyForProgram = createProgramClipboard<Channel>({
    clock,
    mayWrite: (channel) => settings.current.clipboardWrite && channel === bank.shown && screens.shown === 'terminal' && document.hasFocus(),
    write: (text) => bridge.clipboard.writeText(text),
    onCopied: () => {
      osd.notice('COPIED', now())
      wake()
    },
  })
  const remote = createRemote({
    bridge: bridge.remote, elements: page.question, now, later, geometry,
    place: () => ({ session: bank.shown.id, isFree: hasPicture && mayLieOver() && !find.isOpen && !palette.isOpen }),
    setKeys: (keys) => { buttons.setQuestion(keys) },
    onCall: (session) => { bank.raiseCall(session) },
    onHolder: (server) => { osd.tell(holderText(server), (cols) => holderLines(server, cols), now(), HOLDER_SECONDS) },
    onChange: wake,
  })
  const parts = createPartWatch({
    now, later,
    screenOf: (session) => bank.living.find(({ id }) => id === session)?.session.engine ?? null,
    tell: (session, marks, state) => { bridge.remote.part(session, marks, state) },
  })
  const bank = createChannels({
    bridge, clock, restored, wake, settings, screens, lifecycle, mirror, status, director, audio, osd, echo, keys,
    page: { setChannel: page.setChannel, setTitle: createLatestOnly({ clock, pause: TITLE_PAUSE, write: page.setTitle }) },
    view: () => view,
    hasSharedMemory: info.sharedMemory,
    hasFocus: () => document.hasFocus(),
    attach: (session) => {
      find.attach(session)
      palette.attach()
      user.attach(session)
      announcer.attach(session)
      programs.switched()
      settings.switched()
      secureInput.look()
    },
    onOutput: () => { radar.touched(now()) },
    onProgress: () => { tellDock() },
    onCopy: copyForProgram,
    onTouched: ({ id }) => { if (id !== null) parts.touched(id) },
    stream: (channel) => remote.stream(channel),
  })
  const tellDock = createDockFeed({ clock, progress: () => bank.shown.progress, send: (progress) => { bridge.app.setDockProgress(progress) } })
  const secureInput = createSecureInput({
    bridge: bridge.secureInput, bank, notice: (text) => { osd.notice(text, now()) }, say: page.setSecureInput, onChange: wake,
  })
  const secureSign = createSecureSign()
  const radar = createRadarScreen({
    system: bridge.system, now, wake, idleMinutes: () => settings.current.idleMinutes, setSummary: (text) => { page.setRadar(text) },
  })
  const panel = createSettingsPanel({
    root: document.body,
    settings: {
      get current() { return store.current },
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
    forget: (server) => { bridge.remote.forget(server) },
    hasScripting: info.scripting,
    captureShortcut: (on) => { bridge.shortcuts.capture(on) },
    copy: (text) => {
      bridge.clipboard.writeText(text).catch((error: unknown) => { console.warn('The clipboard could not be used', error) })
    },
    paste: () => bridge.clipboard.readText(),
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
  const fitHistory = createHistoryFitter({
    sessions: () => bank.living.map(({ session }) => session), lines: () => settings.current.historyLines, isChoosing: () => screens.shown === 'settings',
  })
  const effects = createSettingsEffects({ now, page, channels: () => bank.living, director, audio, osd, panel, fitView, fitHistory })
  /** Where text may still be pointed at: beside what lies over the terminal. */
  const openGlass = (): ScreenGeometry => palette.uncovered(find.uncovered(geometry()))
  const lookUp = createLookUp({ window, surface: page.surface, geometry: openGlass, files: () => bank.shown })
  const links = createLinks({
    window, surface: page.surface, geometry: openGlass, bridge, osd, lookUp, now, wake, terminal: () => bank.shown.session,
    isBusy: () => find.pointer !== null || palette.isOpen || user.isDragging,
  })
  const pictureOf = createScreenPictures({
    bootSession: () => boot?.screen.session ?? null,
    channel: () => bank.shown,
    panel,
    radar,
    programs,
    links,
    isSearching: () => find.isOpen || palette.isOpen,
    view: () => view,
    settings: () => settings.current,
    reducedMotion: () => reducedMotion.matches,
    presentAt: () => presentAt,
  })

  // --- Who works it ---

  /** Only one of the find line, copy mode and the palette lies over the terminal at a time, and only over the terminal. */
  const mayLieOver = (): boolean => screens.shown === 'terminal' && !lifecycle.isEnding
  const onLieOver = (isOpen: boolean): void => {
    page.setBusy(isOpen)
    if (!isOpen) focusShown()
  }
  const maySearchOn = createRepeatLimit()
  const find = createFind({
    elements: page.find, surface: page.surface, now, geometry,
    mayOpen: mayLieOver,
    mayStep: (t, isLate = false) => maySearchOn(t, isLate || keys.isRepeating),
    onToggle: (isOpen) => {
      if (isOpen) palette.dismiss()
      onLieOver(isOpen)
    },
    dropKey: () => { keys.drop() },
    onTyped,
    onCopy: copyText,
    onChange: wake,
  })
  const mayTurnList = createRepeatLimit()
  const mayJump = createRepeatLimit()
  const palette = createPalette({
    elements: page.palette, surface: page.surface, now, geometry,
    settings: () => store.current,
    channels: () => bank.open,
    mayOpen: mayLieOver,
    isHeld: () => keys.isRepeating,
    mayTurn: (t) => mayTurnList(t, keys.isRepeating),
    idleNow: () => {
      const { number, session } = bank.shown
      return idleWith({
        settings: settings.current, stored: store.current, dpr: view.dpr,
        hasSelection: !session.selection.isEmpty, hasPrompts: session.promptLines.length > 0, hasOutput: session.hasOutput,
        isFullScreenProgram: session.modes.alternateScreen, openChannels: bank.open.length, canReopen: bank.canReopen,
        shownChannel: number, calls: bank.calling.filter((calling) => calling !== number).length,
        mayCover, isKeyIdle: buttons.isIdle,
        hasRemoteLight: remote.hasLight,
      })
    },
    perform: (deed) => {
      if (deed.kind === 'channel') tuner.show(deed.number)
      else if (deed.kind === 'setting') {
        panel.goTo(deed.row, now())
        screens.cover('settings')
      } else {
        const forMain = WINDOW_COMMANDS.find((name) => name === deed.command)
        if (forMain !== undefined) bridge.window.command(forMain)
        else if (isMenuCommand(deed.command)) commandFromMenu(deed.command)
      }
    },
    terminal: () => bank.shown.session,
    onToggle: (isOpen) => {
      if (isOpen) find.dismiss()
      onLieOver(isOpen)
    },
    dropKey: () => { keys.drop() },
    onTyped,
    onChange: wake,
  })
  const closer = createChannelCloser({
    bank, now, jobOf: (id) => bridge.pty.job(id), confirms: () => settings.current.confirmClose,
    ask: (question, seconds) => {
      osd.notice(question, now(), seconds)
      wake()
    },
    show: (number) => { tuner.show(number) },
  })
  const tuner = createTuner({
    bank, screens, skipBoot: lifecycle.skipBoot, now, isRepeating: () => keys.isRepeating, onFull: () => { osd.notice('ALL CHANNELS IN USE', now()) },
    onNoneClosed: () => { osd.notice('NO CHANNEL TO REOPEN', now()) },
    closeShown: closer.close,
  })
  const turnPhosphor = createPhosphorDial({
    now, current: () => settings.current.phosphor, choose: (phosphor) => { settings.set({ phosphor }) }, isRepeating: () => keys.isRepeating,
  })
  const buttons = createButtonBoard({
    now,
    settings: () => settings.current,
    shown: () => screens.shown,
    isFullScreen: () => isFullScreen,
    isSecureByHand: () => secureInput.isByHand,
    find,
    palette,
    command: (name) => { command(name, 'key') },
    windowCommand: (name) => { bridge.window.command(name) },
    type: (text) => {
      lifecycle.skipBoot()
      screens.uncover()
      bank.shown.session.input(text)
    },
    onChange: wake,
  })
  const controls = mountControls(document.body, {
    onKnob: (id, value) => { settings.set({ [id]: value }) },
    onPhosphor: (phosphor) => { settings.set({ phosphor }) },
    onPhosphorStep: turnPhosphor,
    onKeyDown: buttons.press,
    onKeyUp: buttons.release,
    onSound: (sound) => { settings.set({ sound }) },
    onChannel: tuner.show,
    onChannelStep: tuner.step,
    onSettings: () => { screens.toggle('settings') },
    onRelease: (by) => {
      if (by === 'key') {
        keys.drop()
        drawer.dismiss()
      }
      focusShown()
    },
  })
  const drawer = createDrawer({
    now,
    layout: () => view.layout,
    isInUse: () => controls.isInUse,
    isStill: () => reducedMotion.matches || settings.current.effects === 'off',
    onChange: wake,
  })
  const callNotice = createCallNotice((text) => { osd.notice(text, now()) })
  const command = createCommands({
    settings, tuner, screens, clipboard: bridge.clipboard, degauss,
    // Copy mode hands a paste on to the shell under it.
    pastesInto: () => (palette.isOpen || find.mode === 'field' ? null : bank.shown.session),
    mayPaste: createPasteGuard({ osd, now, confirms: () => settings.current.confirmPaste, onAsk: wake }),
    terminal: () => palette.target ?? find.target ?? bank.shown.session,
    dpr: () => view.dpr,
    focusControls: () => {
      drawer.summon()
      controls.focusFirst()
    },
    find: {
      open: () => {
        lifecycle.skipBoot()
        find.open()
      },
      step: find.step,
    },
    toggleCopyMode: () => {
      lifecycle.skipBoot()
      find.toggleCopyMode()
    },
    togglePalette: () => {
      lifecycle.skipBoot()
      palette.toggle()
    },
    toggleSecureInput: secureInput.toggle,
    takeBack: () => { remote.takeBack() },
    jumpToPrompt: (direction) => {
      if (!find.jumpToPrompt(direction) && mayJump(now(), keys.isRepeating)) bank.shown.session.jumpToPrompt(direction)
    },
    pressButton: buttons.strike,
    isRepeating: () => keys.isRepeating,
  })
  const user = listenToUser({
    window, page, keys, focusShown,
    geometry: () => find.place(geometry()),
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
      onTyped()
    },
    onPanelKey: onTyped,
    onPaste: () => { command('paste') },
    takesKey: createSelectionKey({
      isOn: () => settings.current.selectionKeys, selection: () => bank.shown.session.selection, copy: copyText, dropKey: () => { keys.drop() },
    }),
    reader: () => find.pointer,
    links,
    onMenu: links.popUp,
    optionAsAlt: () => settings.current.optionAsAlt,
    onSelected: () => {
      if (settings.current.copyOnSelect) copyText(bank.shown.session.selection.take())
    },
    onPointer: drawer.pointer,
    onEvent: wake,
  })
  listenForFiles({
    window, surface: page.surface,
    mayDrop: () => screens.shown !== 'settings' && bank.shown.state !== 'failed' && !lifecycle.isEnding,
    onOver: () => {
      radar.touched(now())
      if (screens.shown === 'radar') screens.uncover()
    },
    onFiles: (files) => {
      lifecycle.skipBoot()
      const { shell, session } = bank.shown
      if (!typePaths(files.map((file) => bridge.files.pathOf(file)), shell, session)) osd.notice('FILE NAME REFUSED', now())
      focusShown()
      wake()
    },
  })

  link.connect(programs)
  const scripted = createScripted({ bank, tuner, requestClose: closer.request })
  bridge.script.onRequest((request) => {
    // Whoever gives an order wants to see the channel, and not the radar that comes back in the next frame.
    if (request.deed.kind !== 'list') radar.touched(now())
    void scripted(request).then((answer) => {
      bridge.script.answer(answer)
      wake()
    })
  })
  bridge.settings.onChange(store.receive)
  bridge.menu.onClosed(lookUp.menuClosed)
  bridge.menu.onCommand(commandFromMenu)
  bridge.system.onLoad((load) => {
    effects.loaded(load, settings.current)
    wake()
  })
  bridge.window.onPlace((next) => {
    place = next
    wake()
  })
  bridge.window.onFullScreen((on) => {
    isFullScreen = on
    // Main says so when the window has its new size.
    form.windowResized()
    fitView()
    wake()
  })
  bridge.window.onLowered(() => {
    // Whoever calls the monitor wants to type, and the first letter must not be spent on the radar.
    radar.touched(now())
    if (screens.shown === 'radar') screens.uncover()
  })
  bridge.remote.onWatch(parts.watch)
  bridge.remote.onTrusted((servers) => { panel.setServers(servers) })
  void bridge.remote.trusted().then((servers) => { panel.setServers(servers) })
  bridge.shortcuts.onDropDownState((state) => { panel.setDropDownState(state) })
  void bridge.shortcuts.dropDownState().then((state) => { panel.setDropDownState(state) })
  window.addEventListener('resize', () => {
    form.windowResized()
    fitView()
  })
  watchPixelRatio(window, fitView)
  document.addEventListener('visibilitychange', () => {
    // Whoever brings the window back is there.
    if (!document.hidden) radar.touched(now())
    wake()
  })

  /** From the menu, with a shortcut or out of the palette. */
  function commandFromMenu(name: MenuCommand): void {
    // What it does may be meant for the field with the keyboard.
    lookUp.release()
    // Chosen with the mouse, it is the only sign that somebody is there.
    radar.touched(now())
    command(name)
    wake()
  }

  function mayCover(cover: Cover): boolean {
    // The channel says why its shell could not start.
    return hasPicture && !lifecycle.isEnding && (cover !== 'radar' || bank.shown.state !== 'failed')
  }

  /** What the user has copied with a key of ours. The menu copies as every app does, without a word. */
  function copyText(text: string): void {
    bridge.clipboard.writeText(text).then(() => {
      osd.notice('COPIED', now())
      wake()
    }, (error: unknown) => { console.warn('The clipboard could not be used', error) })
  }

  /** Whoever types looks at the screen, and nothing may lie over it. */
  function onTyped(): void {
    audio.keyClick()
    drawer.dismiss()
  }

  /** Whatever is on the screen gets the keyboard. */
  function focusShown(): void {
    if (screens.shown === 'settings') panel.open(now())
    else if (screens.shown === 'radar') page.radar.focus({ preventScroll: true })
    else if (find.isOpen) find.focus()
    else if (palette.isOpen) palette.focus()
    else page.focusInput()
  }

  /** The one place where the tube changes hands: first the old screen lets go of the keyboard, then the new one takes it. */
  function changeScreen(shown: ScreenKind, previous: ScreenKind): void {
    const t = now()
    const isCovered = shown !== 'terminal'
    find.dismiss()
    palette.dismiss()
    programs.screenChanged(previous, t)
    settings.switched()
    user.setCovered(isCovered)
    if (previous === 'settings') {
      panel.close(t)
      fitHistory()
    }
    if (!isCovered) bank.shown.session.comeUp()
    // One may have been installed since the last time.
    if (shown === 'settings') void bridge.shells.list().then((shells) => { panel.setShells(shells) })
    tendRadar()
    if (!isCovered) page.setScreen(shown)
    if (previous !== 'boot') {
      focusShown()
      director.screenChanged(t)
    }
    if (isCovered) page.setScreen(shown)
    wake()
  }

  /** Programs may have scenes for the idle screen, and then nobody sees the radar (SCENE-02). */
  function tendRadar(): void {
    if (screens.shown === 'radar') radar.tend(programs.stage('idle') === null ? 'radar' : 'program')
    else radar.tend(null)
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

  function switchCoilOn(t: number): boolean {
    const isCold = director.degauss(t)
    if (isCold) audio.thump()
    return isCold
  }

  function degauss(): void {
    const t = now()
    if (!switchCoilOn(t)) osd.notice('COIL IS HOT', t)
    wake()
  }

  function fitView(): void {
    const next = measure(view, settings.current, form.read())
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

  /** What the on-screen display must not cover: the cursor, or a question of the monitor. */
  function placeToSpare({ grid, cursor }: Pick<ScreenPicture, 'grid' | 'cursor'>): Pick<CursorState, 'col' | 'row' | 'visible'> {
    return remote.rowOfLine === null ? cursor : { col: grid.cols - 1, row: remote.rowOfLine, visible: true }
  }

  /** One look at the state: updates the page, draws if that makes a difference, and says when to look again. */
  function tick(t: number): number {
    if (boot !== null) boot.screen.advance(t - boot.startedAt)
    settings.look(t)
    programs.look(t)
    const idleNext = watchIdleTime(t)
    tendRadar()
    const { shown } = screens
    secureInput.look()
    find.advance()
    const picture = remote.apply(palette.apply(find.apply(pictureOf(shown, t), t), t), t)
    const channels = bank.lamps(t, reducedMotion.matches)
    const leds = programs.leds(bank.shown.state === 'failed' ? failedLeds(director.leds(t)) : director.leds(t), t)
    const faces = buttons.faces(t)
    const drawerOut = drawer.look(t)
    controls.update(view.layout, settings.current, leds, channels, {
      calling: bank.calling, busy: bank.busy, settingsOpen: shown === 'settings', keys: faces, drawer: { isOpen: drawer.isOpen, out: drawerOut },
    })
    callNotice.look(bank.calling, view.layout.drawer === null ? isThere(view.layout.leds[CALL_LAMP]) : drawer.isOpen)
    const notice = osd.text(t)
    // The settings have a line of their own for it.
    const hasOsd = shown !== 'settings'
    page.setOsd(hasOsd ? notice : '')
    page.setProgress(shown === 'terminal' ? bank.shown.progress.at(t) : null)
    const signal = director.signal(t, settings.current)
    last = { picture, channels, signal }

    const { visuals } = controls
    const { drawn, next } = painter.paint({
      input: {
        time: t,
        grid: hasOsd ? osd.apply(picture.grid, placeToSpare(picture), t) : picture.grid,
        cursor: picture.cursor,
        vectors: secureSign.draw(picture.vectors, secureInput.isOn, view.layout, t),
        images: picture.images,
        plates: picture.plates,
        settings: settings.current,
        signal,
        leds,
        channels: lampsAt(channels, leds.power),
        controls: {
          ...visuals,
          pressedKey: visuals.pressedKey === -1 ? buttons.struck(t) : visuals.pressedKey,
          highlighted: visuals.highlighted ?? picture.highlighted,
        },
        keys: faces,
        drawer: drawerOut,
        place,
        reducedMotion: reducedMotion.matches,
      },
      view: { layout: view.layout, dpr: view.dpr, fontSize: picture.fontSize },
      // Pictures taken by tests are SDR and would cut off anything brighter.
      headroom: highDynamicRange.matches && !info.e2e ? HDR_HEADROOM : 1,
      animating: picture.animating || director.isAnimating(t) || secureSign.isMoving(t),
      calm: picture.calm,
    })
    echo.frame(performance.now(), drawn)
    if (drawn && shown === 'terminal') programs.stage('terminal')?.painted()
    if (drawn && shown === 'radar') (programs.stage('idle') ?? radar).painted()
    if (drawn && shadowOf !== view.layout) {
      shadowOf = view.layout
      bridge.window.drawn()
    }

    const mirrorNext = shown === 'terminal' ? Math.min(mirror.update(bank.shown.session, t), announcer.update(t)) : Number.POSITIVE_INFINITY
    const mustPoll = notice !== '' || picture.pending || user.pointerIsDown
    return Math.min(
      next, picture.next, mirrorNext, idleNext, director.nextChange(t), buttons.nextChange(t), bank.nextChange(t, reducedMotion.matches),
      settings.nextChange(t), programs.nextChange(t), drawer.nextChange(t), remote.nextChange(t),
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
      notices: () => link.notices,
      director, bank, programs, painter, audio, user, echo, radar, wake,
    })
  }

  effects.begin(settings.current)
  showView()
  page.focusInput()
  void Promise.all([bank.start(), display.start()]).then(powerOn)
}
