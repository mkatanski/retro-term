import { acceleratorOf, belongsToMacOS } from '@shared/accelerator'
import { commandWith, type ShortcutOverrides } from '@shared/commands'
import type { OptionAsAlt } from '@shared/settings'
import { isKey } from '../chassis/controls'
import type { ScreenKind } from '../contracts/test-api'
import { attachInput, createLiveLayout, type AttachedInput, type AttachInputOptions, type ScreenGeometry } from '../input'
import type { TerminalSession } from '../terminal'
import type { HeldKeys } from './held-keys'
import { createLatencyLog } from './latency-log'
import type { Page } from './page'

/** Whatever the user does may change the picture; the frame loop finds out whether it did. */
const USER_EVENTS = [
  'pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'keyup', 'input', 'compositionupdate', 'compositionend', 'focusin', 'focusout',
] as const
/** What only a person does. A move does not count by itself: browsers report one whenever the page changes under the mouse. */
const HUMAN_EVENTS = ['pointerdown', 'wheel', 'keydown', 'input', 'compositionupdate'] as const
/** Events by which text can reach the shell. */
const TYPING_EVENTS = ['keydown', 'input', 'compositionend'] as const
const MODIFIER_KEYS: readonly string[] = ['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Fn']
/** Points the mouse must move to end the radar: a nudge of the desk does not (RADAR-03). */
const NUDGE = 6

export interface UserInputOptions {
  readonly window: Window
  readonly page: Pick<Page, 'canvas' | 'input' | 'surface'>
  readonly keys: HeldKeys
  readonly shown: () => ScreenKind
  readonly shortcuts: () => ShortcutOverrides
  readonly geometry: () => ScreenGeometry
  /** Gives the keyboard to what is on the screen. */
  readonly focusShown: () => void
  /** The user is there. */
  readonly onPresence: () => void
  /** The user has come back to the radar. */
  readonly onWake: () => void
  /** Text was sent to the shell. */
  readonly onTyped: () => void
  /** A key was pressed on the settings screen. */
  readonly onPanelKey: () => void
  readonly onPaste: () => void
  /** A key of the terminal that is carried out here instead (SEL-06). */
  readonly takesKey: NonNullable<AttachInputOptions['takesKey']>
  /** Copy mode, while it reads with the mouse. */
  readonly reader: NonNullable<AttachInputOptions['reader']>
  readonly links: NonNullable<AttachInputOptions['links']>
  readonly onMenu: (event: MouseEvent) => void
  /** The mouse has selected something in the terminal, and let go. */
  readonly onSelected: () => void
  /** Which Option key is Alt (INPUT-21). */
  readonly optionAsAlt: () => OptionAsAlt
  /** The mouse is there, CSS px in the window, or has left the window (null); `isPressed` while it holds a button. */
  readonly onPointer: (at: { readonly x: number; readonly y: number } | null, isPressed: boolean) => void
  /** Something happened that may be visible. */
  readonly onEvent: () => void
}

export interface UserInput {
  /** From now on this is the terminal that the keys and the mouse belong to, while the tube shows it. */
  attach(session: TerminalSession): void
  /** While something covers the terminal, nothing reaches it. Whoever has the keyboard next must take the focus. */
  setCovered(isCovered: boolean): void
  /** A drag may scroll on its own while the pointer rests. */
  readonly pointerIsDown: boolean
  /** It is held for something of ours: a selection, a link, a knob. The program does not hear of it. */
  readonly isDragging: boolean
  /** Milliseconds from each key event to the PTY write. */
  readonly latency: readonly number[]
}

/** Keyboard, mouse and focus of the window. */
export function listenToUser(options: UserInputOptions): UserInput {
  const { window, page, keys, shown, shortcuts, geometry, focusShown, onPresence, onWake, onTyped, onPanelKey, onPaste, takesKey, reader, links, onMenu, onSelected, optionAsAlt, onPointer, onEvent } = options
  const { document, performance } = window
  const latency = createLatencyLog()
  const keyboard = createLiveLayout(window.navigator)
  let session: TerminalSession | null = null
  let attached: AttachedInput | null = null
  let isCovered = false
  let pointerIsDown = false
  let pointer: { readonly x: number; readonly y: number } | null = null
  /** Where the mouse was when it was first seen over the radar. */
  let restedAt: { readonly x: number; readonly y: number } | null = null
  /** A modifier was pressed at the radar, and nothing else since: it may be half of a shortcut. */
  let hasLoneModifier = false
  /** The press that ended the radar asks for a menu, too, if it was one with the right button. */
  let hasWokenWithPress = false

  // On the way down to the element, so that this runs before anybody else hears of it.
  const listen = <Type extends keyof WindowEventMap>(types: readonly Type[], listener: (event: WindowEventMap[Type]) => void, passive = true): void => {
    for (const type of types) window.addEventListener(type, listener, { capture: true, passive })
  }
  const swallow = (event: Event): void => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const isBare = ({ target }: Event): boolean => {
    const bare: readonly (EventTarget | null)[] = [page.canvas, document.body, document.documentElement]
    return bare.includes(target)
  }

  const isShortcut = (event: KeyboardEvent): boolean => {
    const accelerator = acceleratorOf(event)
    return accelerator !== null && commandWith(accelerator, shortcuts()) !== null
  }

  const isForMacOS = (event: KeyboardEvent): boolean => {
    const accelerator = acceleratorOf(event)
    return accelerator !== null && belongsToMacOS(accelerator)
  }

  /** The event that ends the radar goes nowhere else. */
  const wakeWith = (event: Event): void => {
    swallow(event)
    onWake()
    onPresence()
    onEvent()
  }

  listen(['keydown'], (event) => {
    if (!keys.pressed(event)) {
      swallow(event)
      return
    }
    if (shown() !== 'radar') {
      if (shown() === 'settings' && !MODIFIER_KEYS.includes(event.key)) onPanelKey()
      return
    }
    hasLoneModifier = MODIFIER_KEYS.includes(event.key)
    // The menu knows what a shortcut means here, and quitting or hiding needs no terminal first.
    if (hasLoneModifier || isShortcut(event) || isForMacOS(event)) return
    keys.drop()
    wakeWith(event)
  }, false)
  listen(['keyup'], (event) => {
    keys.released()
    if (shown() === 'radar' && hasLoneModifier) wakeWith(event)
    hasLoneModifier = false
  }, false)
  listen(['mousedown', 'wheel'], (event) => {
    hasWokenWithPress = shown() === 'radar' && event.type === 'mousedown'
    if (shown() === 'radar' && (event.target === page.surface || isBare(event))) wakeWith(event)
  }, false)
  listen(['contextmenu'], (event) => {
    if (shown() === 'radar' || hasWokenWithPress) swallow(event)
  }, false)
  // A control on the chassis does what it does, and the terminal is back. A key decides that itself: it may be the radar's.
  listen(['pointerdown'], (event) => {
    if (shown() === 'radar' && event.target !== page.surface && !isBare(event) && !isKey(event.target)) onWake()
  })
  listen(['mousemove'], (event) => {
    if (shown() !== 'radar') return
    restedAt ??= { x: event.screenX, y: event.screenY }
    if (Math.hypot(event.screenX - restedAt.x, event.screenY - restedAt.y) > NUDGE) wakeWith(event)
  }, false)
  listen(['pointermove'], ({ screenX: x, screenY: y }) => {
    if (pointer !== null && (pointer.x !== x || pointer.y !== y)) onPresence()
    pointer = { x, y }
  })

  listen(['pointermove', 'pointerup'], ({ clientX, clientY, buttons }) => { onPointer({ x: clientX, y: clientY }, buttons !== 0) })
  document.documentElement.addEventListener('pointerleave', ({ buttons }) => {
    onPointer(null, buttons !== 0)
    onEvent()
  })

  listen(HUMAN_EVENTS, onPresence)
  listen(TYPING_EVENTS, (event) => { latency.begin(event.timeStamp) })
  listen(USER_EVENTS, onEvent)
  listen(['pointerdown'], () => { pointerIsDown = true })
  listen(['pointerup', 'pointercancel'], () => { pointerIsDown = false })
  // The corners of the window and the corners of the glass belong to no control. A press there would take the
  // focus from the screen, and typing would go nowhere.
  window.addEventListener('mousedown', (event) => {
    if (!isBare(event)) return
    event.preventDefault()
    if (document.activeElement === document.body) focusShown()
  })
  window.addEventListener('focus', () => {
    keyboard.refresh()
    if (document.activeElement === document.body) focusShown()
  })

  const connect = (): void => {
    // Text in composition still goes to the terminal it was typed for.
    attached?.dispose()
    attached = null
    if (session === null || isCovered) return
    attached = attachInput({
      textarea: page.input,
      surface: page.surface,
      session,
      geometry,
      onPaste,
      isShortcut: (event) => isShortcut(event) || isForMacOS(event),
      takesKey,
      layout: keyboard.layout,
      links,
      reader,
      onSelected,
      optionAsAlt,
      onMenu: (event) => {
        // The menu takes the release of the button for itself.
        pointerIsDown = false
        onMenu(event)
      },
      onActivity: (kind) => {
        if (kind === 'key') {
          latency.end(performance.now())
          onTyped()
        }
        onEvent()
      },
    })
  }

  return {
    attach(next) {
      if (next === session) return
      const hadFocus = document.activeElement === page.input
      session = next
      connect()
      if (hadFocus && !isCovered) page.input.focus({ preventScroll: true })
    },
    setCovered(next) {
      if (next === isCovered) return
      isCovered = next
      restedAt = null
      hasLoneModifier = false
      connect()
    },
    get pointerIsDown() {
      return pointerIsDown
    },
    get isDragging() {
      return pointerIsDown && attached?.isReporting !== true
    },
    latency: latency.values,
  }
}
