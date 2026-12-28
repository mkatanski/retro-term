import type { TrustedServer } from '@shared/api'
import type { DropDownState, ShellList } from '@shared/ipc'
import type { ChassisLayout } from '../chassis/layout'
import type { CursorState } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import { computeGridMetrics } from '../gpu/text'
import { pictureToPoint, pointToPicture } from '../input/point-to-cell'
import { factLines, type Machine } from './catalog/values'
import { watchMouse } from './dom/mouse'
import './dom/panel.css'
import { WidgetTree } from './dom/render'
import { describe, WRITING_KEY, type Box } from './dom/widgets'
import { draw, motionAge, shownRow, type Picture } from './draw/draw'
import type { PanelView } from './draw/view'
import { isLive } from './figures/choose'
import type { Happening, KeyInput, PanelEvent } from './model/events'
import { panelLayout } from './layout'
import { NO_LOAD, noteLoad } from './load-history'
import { reduce } from './model/reduce'
import { initialState, takesShortcuts, type PanelState } from './model/state'
import { statusOf } from './model/status'
import { panelFontSize } from './panel-font-size'
import { twinOf } from './twin'
import type { PanelFrame, SettingsPanel, SettingsPanelOptions } from './types'

const NO_CURSOR: CursorState = { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 }
const FIRST_METRICS: GridMetrics = { cols: 104, rows: 20, cellWidth: 10, cellHeight: 26.5, originX: 0, originY: 0 }

const keyOf = ({ code, key, metaKey, ctrlKey, altKey, shiftKey, repeat }: KeyboardEvent): KeyInput => ({ code, key, metaKey, ctrlKey, altKey, shiftKey, repeat })

export function createSettingsPanel(options: SettingsPanelOptions): SettingsPanel {
  const { root } = options
  const document = root.ownerDocument
  const window = document.defaultView
  const tree = new WidgetTree(document)
  const layer = document.createElement('div')
  layer.className = 'rt-panel-mouse'
  layer.hidden = true

  let state: PanelState = { ...initialState(options.settings.current), hasScripting: options.hasScripting ?? true }
  let metrics = FIRST_METRICS
  let fontSize = 25
  let dialog: HTMLElement | null = null
  let picture: Picture | null = null
  let frame: PanelFrame | null = null
  /** What the last picture was drawn from. */
  let drawn = ''
  let capturing = false
  let windowFocused = true
  let load = NO_LOAD
  /** The last time the app named, and the wall clock then. */
  let clock = { t: 0, wall: 0 }
  let disposed = false

  const wall = (): number => (window?.performance.now() ?? 0) / 1000
  const now = (): number => options.now?.() ?? clock.t + (wall() - clock.wall)
  const heard = (t: number): void => {
    clock = { t, wall: wall() }
  }
  const still = (): boolean => options.settings.current.effects === 'off' || options.reducedMotion()

  const machineAt = (t: number): Machine => {
    const facts = options.facts()
    return { facts, dropDown: state.dropDown, uptime: Math.max(0, t - facts.startedAt) }
  }

  const place = ({ x, y, width, height }: Box): Box => {
    const geometry = options.geometry()
    const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].map(([px = 0, py = 0]) => pictureToPoint({ x: px, y: py }, geometry))
    const [xs, ys] = [corners.map((corner) => corner.x), corners.map((corner) => corner.y)]
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
  }

  /** Releases or takes the shortcuts of the menu and the global one, as the recorder and the find line need. */
  const syncCapture = (): void => {
    const wanted = state.open && windowFocused && takesShortcuts(state)
    if (wanted === capturing) return
    capturing = wanted
    options.captureShortcut(wanted)
  }

  const viewAt = (t: number): PanelView => {
    const machine = machineAt(t)
    return { state, machine, status: statusOf(state, machine, t), load: load.samples, t, still: still() }
  }

  /** The field shows a figure that changes by itself. */
  const isLiveIn = (view: PanelView): boolean => isLive(shownRow(view)) && panelLayout(state).field !== null

  /** Everything a picture depends on, as one string: the same string means the same picture. */
  const fingerprint = (view: PanelView): string => {
    const { facts, uptime } = view.machine
    return JSON.stringify([
      view.status, Math.floor(uptime / 60), facts.openChannels, facts.runningChannels, facts.calling, facts.version, facts.gpu, facts.shell, facts.terminal,
      metrics, view.still, isLiveIn(view) ? load.at : 0, motionAge(view),
    ])
  }

  let drawnState: PanelState | null = null
  const refresh = (t: number): void => {
    if (!state.open) return
    const view = viewAt(t)
    const print = fingerprint(view)
    if (picture !== null && drawnState === state && print === drawn) return
    drawnState = state
    drawn = print
    picture = draw(view, metrics)
    frame = { grid: picture.grid, vectors: picture.vectors, cursor: NO_CURSOR, highlighted: twinOf(shownRow(view)) }
    const rendered = tree.render(describe(view, picture), place)
    if (dialog !== rendered.root) {
      dialog?.remove()
      dialog = rendered.root
      listen(dialog)
      root.append(dialog)
    }
    dialog.hidden = false
    const { screen } = options.geometry().layout
    layer.style.cssText = `left:${screen.x}px;top:${screen.y}px;width:${screen.width}px;height:${screen.height}px`
    if (rendered.focus !== null && document.activeElement !== rendered.focus) rendered.focus.focus({ preventScroll: true })
  }

  const dispatch = (event: PanelEvent): boolean => {
    const result = reduce(state, event)
    const changed = result.state !== state
    state = result.state
    for (const effect of result.effects) {
      switch (effect.type) {
        case 'set': options.settings.set(effect.patch); break
        case 'run': options.run(effect.action); break
        case 'copy': options.copy(factLines(machineAt(event.t))); break
        case 'copy-text': options.copy(effect.text); break
        case 'paste': paste(); break
        case 'close': options.onClose(); break
        case 'forget': options.forget(effect.server); break
      }
    }
    syncCapture()
    if (changed && state.open) {
      refresh(event.t)
      options.onChange()
    }
    return result.prevent
  }
  const send = (event: Happening): void => {
    if (state.open) dispatch({ ...event, t: now() })
  }
  function paste(): void {
    void options.paste?.().then((text) => {
      if (!disposed) send({ type: 'paste', text })
    }, () => undefined)
  }

  /** The input in which the text of a key is written; it holds what somebody types before the state does. */
  const writingInput = (): HTMLInputElement | null => {
    const element = state.picker?.writing == null ? undefined : tree.element(WRITING_KEY)
    return element instanceof HTMLInputElement ? element : null
  }
  /** Tells the screen what the input holds and what is marked in it, whoever has changed it. */
  const readInput = (): void => {
    const input = writingInput()
    if (input !== null) send({ type: 'write', text: input.value, from: input.selectionStart ?? input.value.length, to: input.selectionEnd ?? input.value.length })
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!state.open) return
    // An input method and dead keys mean the letters they make, not the screen: Return only confirms them.
    if (writingInput() === event.target && (event.isComposing || event.key === 'Dead' || event.key === 'Process')) return
    // Not stopped: the app hears the key for its click. The terminal cannot, its input is not in here.
    if (dispatch({ type: 'key', key: keyOf(event), t: now() })) event.preventDefault()
  }
  const onKeyUp = (event: KeyboardEvent): void => {
    if (state.open) dispatch({ type: 'keyup', key: keyOf(event), t: now() })
  }
  const onClick = (event: MouseEvent): void => {
    const click = tree.clickOf(event.target)
    if (click === undefined) return
    event.preventDefault()
    send(click)
  }
  /** The focus must not leave the screen while it is open: what is drawn as focused has the keyboard. */
  const onFocusOut = (event: FocusEvent): void => {
    if (!state.open || disposed || !windowFocused) return
    const next = event.relatedTarget
    if (next instanceof Node && dialog?.contains(next) === true) return
    window?.queueMicrotask(() => {
      if (state.open && !disposed && dialog?.contains(document.activeElement) !== true) {
        drawnState = null
        refresh(now())
      }
    })
  }
  function listen(element: HTMLElement): void {
    element.addEventListener('keydown', onKeyDown)
    element.addEventListener('keyup', onKeyUp)
    element.addEventListener('click', onClick)
    element.addEventListener('input', readInput)
    element.addEventListener('focusout', onFocusOut)
  }

  const onBlur = (): void => {
    windowFocused = false
    if (state.open) dispatch({ type: 'blur', t: now() })
    syncCapture()
  }
  const onFocus = (): void => {
    windowFocused = true
    syncCapture()
    if (state.open) {
      drawnState = null
      refresh(now())
    }
  }
  const onSelection = (): void => {
    if (writingInput() === document.activeElement) readInput()
  }
  document.addEventListener('selectionchange', onSelection)
  window?.addEventListener('blur', onBlur)
  window?.addEventListener('focus', onFocus)

  const stopMouse = watchMouse({
    layer,
    toPicture: (client) => pointToPicture(client, options.geometry()),
    areas: () => picture?.areas ?? [],
    state: () => state,
    rowHeight: () => metrics.cellHeight,
    send,
  })
  root.append(layer)

  return {
    get isOpen() {
      return state.open
    },
    open(t) {
      heard(t)
      if (state.open) {
        drawnState = null
        refresh(t)
        return
      }
      load = NO_LOAD
      layer.hidden = false
      dispatch({ type: 'resize', cols: metrics.cols, rows: metrics.rows, t })
      dispatch({ type: 'open', settings: options.settings.current, t })
    },
    goTo(row, t) {
      heard(t)
      dispatch({ type: 'go-to', row, t })
    },
    close(t) {
      heard(t)
      if (!state.open) return
      dispatch({ type: 'close', t })
      layer.hidden = true
      if (dialog !== null) dialog.hidden = true
      picture = null
      frame = null
      options.onChange()
    },
    setView(layout: ChassisLayout, dpr: number) {
      fontSize = panelFontSize(layout, dpr)
      const next = computeGridMetrics(layout.screen, fontSize, dpr, layout.scale)
      // Compared to the pixel: a drag that goes on would measure on a scale that has moved.
      const moved = JSON.stringify(next) !== JSON.stringify(metrics)
      metrics = next
      if (moved) dispatch({ type: 'resize', cols: next.cols, rows: next.rows, t: now() })
      if (state.open) {
        refresh(now())
        options.onChange()
      }
    },
    get fontSize() {
      return fontSize
    },
    get metrics() {
      return metrics
    },
    setDropDownState(next: DropDownState) {
      dispatch({ type: 'drop-down', state: next, t: now() })
    },
    setShells(shells: ShellList) {
      dispatch({ type: 'shells', shells, t: now() })
    },
    setServers(servers: readonly TrustedServer[]) {
      dispatch({ type: 'servers', servers, t: now() })
    },
    settingsChanged(t) {
      heard(t)
      dispatch({ type: 'settings', settings: options.settings.current, t })
    },
    frame(t) {
      heard(t)
      load = noteLoad(load, t, () => options.load())
      refresh(t)
      if (frame === null) {
        picture = draw(viewAt(t), metrics)
        frame = { grid: picture.grid, vectors: picture.vectors, cursor: NO_CURSOR, highlighted: null }
      }
      return frame
    },
    isAnimating(t) {
      return state.open && motionAge(viewAt(t)) !== null
    },
    nextChange(t) {
      if (!state.open) return Infinity
      const view = viewAt(t)
      const times = [
        state.message !== null && state.message.until > t ? state.message.until : Infinity,
        isLiveIn(view) ? Math.floor(t) + 1 : Infinity,
        // The uptime is shown in minutes.
        state.page === 'service' ? t + 60 - (view.machine.uptime % 60) : Infinity,
      ]
      return Math.min(...times)
    },
    dispose() {
      disposed = true
      if (capturing) options.captureShortcut(false)
      capturing = false
      stopMouse()
      document.removeEventListener('selectionchange', onSelection)
      window?.removeEventListener('blur', onBlur)
      window?.removeEventListener('focus', onFocus)
      dialog?.remove()
      layer.remove()
    },
  }
}
