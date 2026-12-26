import type { ChassisForm, Rect } from '../../renderer/chassis/layout'
import { keepReachable } from '../window/window-bounds'
import { displayOf, hasRoomAbove, loweredBounds, raisedTop, type DisplayArea } from './lowered-place'
import { Travel } from './travel'

/** What the drop-down does with the window of the app and with the app itself. */
export interface DropDownWindow {
  bounds(): Rect
  setBounds(bounds: Rect): void
  moveTo(x: number, y: number): void
  /** Whether the user sees the window and the app is the one in use. */
  isInFront(): boolean
  isAppActive(): boolean
  /** False also when Cmd+H has put the whole app away. */
  isVisible(): boolean
  /** Calls back, perhaps at once, when the window is neither minimised nor in full screen. */
  release(ready: () => void): void
  /** Nobody waits for that any more: the window stays where the user can see it, and nothing calls back. */
  stopRelease(): void
  /** Makes it a window that lies above all others on every space, above the menu bar, too, as long as it travels. */
  float(): void
  /** Above the menu bar again, for the way up. */
  travel(): void
  /** Below menus and input method windows, now that it has arrived. */
  settle(): void
  /** Takes everything back that float() has done. */
  becomeOrdinary(): void
  /** Shows the window and gives it the keyboard. */
  present(): void
  hide(): void
  /** Gives the keyboard to the app that was in front before this one. */
  handBack(): void
}

export interface DropDownOptions {
  readonly window: DropDownWindow
  readonly displays: { all(): readonly [DisplayArea, ...DisplayArea[]]; underPointer(): DisplayArea }
  /** Of the chassis: the window needs room for it. */
  readonly form: () => ChassisForm
  /** Whether it leaves as soon as another app is used. */
  readonly hidesOnLeave: () => boolean
  /** Without the travel. */
  readonly atOnce: () => boolean
  /** The user wants the monitor now, and will type into it. */
  readonly onSummon: () => void
  /** Seconds. */
  readonly now: () => number
}

/**
 * ordinary: the window belongs to the user. parked: the same, but hidden after it has gone up. preparing: it is
 * still coming out of the Dock or of full screen.
 */
type State = 'ordinary' | 'parked' | 'preparing' | 'lowering' | 'lowered' | 'raising' | 'closed'

export const PREPARE_LIMIT_MS = 3000
/** While the Dock icon goes away macOS may take the app out of use for a moment. That is no reason to leave again. */
export const GRACE_MS = 400
/** Twice for each frame of a 60 Hz display, once for each of a 120 Hz one. */
const STEP_MS = 8

/**
 * Lowers the monitor from the top edge of a display into any app, and pulls it up again (PRD 4.22). One key, and each
 * press can be seen: a monitor in front goes away, any other comes.
 */
export class DropDown {
  readonly #options: DropDownOptions
  #state: State = 'ordinary'
  #display: DisplayArea | null = null
  /** Where the window goes back to. */
  #home: Rect | null = null
  /** Where it was put when it came down. */
  #end: Rect | null = null
  /** It is the ordinary window that goes up, from its own place. Called back, it is an ordinary window again there. */
  #isOrdinary = false
  /** False until lowering has made this the app in use. Before that, macOS may report that it is not. */
  #inUse = false
  /** Of a press while preparing: whether the monitor is still to come. */
  #wanted = false
  #preparation: NodeJS.Timeout | null = null
  #graceUntil = 0
  #graceTimer: NodeJS.Timeout | null = null
  #travelTimer: NodeJS.Timeout | null = null

  constructor(options: DropDownOptions) {
    this.#options = options
  }

  /** While true the bounds of the window are not those the user has given it. */
  get holdsWindow(): boolean {
    return this.#state === 'lowering' || this.#state === 'lowered' || this.#state === 'raising'
  }

  get isDown(): boolean {
    return this.#state === 'lowering' || this.#state === 'lowered'
  }

  /** The shortcut, or the menu item. */
  press(): void {
    const isLost = this.#state === 'lowered' && !this.#options.window.isVisible()
    if (this.#state === 'preparing') this.#wanted = !this.#wanted
    else if (this.#state === 'raising' || isLost) this.#lowerAgain()
    else if (this.isDown) this.raise()
    else if (this.#state !== 'closed') this.#prepare()
  }

  raise(): void {
    if (this.isDown) this.#goUp()
  }

  #goUp(): void {
    const { window, displays, atOnce } = this.#options
    const bounds = window.bounds()
    const display = displayOf(bounds, displays.all()) ?? this.#display ?? displays.underPointer()
    this.#endGrace()
    this.#state = 'raising'
    if (atOnce() || !hasRoomAbove(bounds, display, displays.all())) {
      this.#park()
      return
    }
    window.travel()
    const top = raisedTop(bounds.height, display)
    this.#travel({ to: top, fullWay: display.workArea.y - top }, () => { this.#park() })
  }

  /** A click in the Dock or a second start asks for the window as the user has placed it. */
  showOrdinary(): void {
    if (this.#state === 'closed') return
    if (this.holdsWindow) this.#becomeOrdinary()
    this.#stopWaiting()
    this.#state = 'ordinary'
    this.#options.window.present()
  }

  /** The app has become the one in use. */
  appCame(): void {
    this.#inUse = true
    if (this.#state === 'parked') this.showOrdinary()
  }

  /** Another app is used now. A dialog of this app does not count: with it, the app stays in use (DROP-04). */
  appLeft(): void {
    const mayLeave = this.#inUse && this.isDown && !this.#isOrdinary && this.#options.hidesOnLeave()
    this.#inUse = false
    if (!mayLeave) return
    const grace = this.#graceUntil - this.#options.now() * 1000
    if (grace <= 0) this.raise()
    else {
      this.#endGrace()
      this.#graceTimer = setTimeout(() => {
        this.#graceTimer = null
        if (!this.#options.window.isAppActive()) this.raise()
      }, grace)
    }
  }

  displaysChanged(): void {
    const { window, displays } = this.#options
    if (this.#state === 'raising') this.#park()
    if (this.#state === 'ordinary' || this.#state === 'parked') {
      const bounds = window.bounds()
      const reachable = this.#reachable(bounds)
      if (reachable !== bounds) window.setBounds(reachable)
    }
    if (!this.isDown) return
    if (this.#isOrdinary) {
      this.#stopTravel()
      window.setBounds(this.#reachable(this.#home ?? window.bounds()))
      this.#stayOrdinary()
      return
    }
    const same = displays.all().find(({ id }) => id === this.#display?.id)
    if (same !== undefined && isSameRect(same.bounds, this.#display?.bounds)) return
    this.#stopTravel()
    this.#display = same ?? displays.underPointer()
    this.#end = loweredBounds(this.#home ?? window.bounds(), this.#display, this.#options.form())
    window.setBounds(this.#end)
    this.#arrive()
  }

  dispose(): void {
    this.#stopTravel()
    this.#endGrace()
    this.#stopWaiting()
    this.#state = 'closed'
  }

  #prepare(): void {
    const { window } = this.#options
    const wasInFront = window.isInFront()
    this.#state = 'preparing'
    this.#wanted = true
    this.#preparation = setTimeout(() => {
      this.#stopWaiting()
      this.#state = 'ordinary'
    }, PREPARE_LIMIT_MS)
    window.release(() => {
      this.#stopWaiting()
      const isInUse = wasInFront && window.isAppActive()
      if (this.#wanted && isInUse) this.#putAway()
      else if (this.#wanted) this.#lower()
      else if (isInUse) this.showOrdinary()
      else {
        window.hide()
        this.#leave()
      }
    })
  }

  /** The user has had the ordinary window in front, and has pressed the key. */
  #putAway(): void {
    const { window, displays } = this.#options
    this.#isOrdinary = true
    this.#home = window.bounds()
    this.#end = this.#home
    this.#display = displayOf(this.#home, displays.all()) ?? displays.underPointer()
    this.#goUp()
  }

  #lower(): void {
    const { window, displays, form, atOnce, now, onSummon } = this.#options
    this.#isOrdinary = false
    const display = displays.underPointer()
    onSummon()
    this.#graceUntil = now() * 1000 + GRACE_MS
    this.#home = window.bounds()
    this.#display = display
    const end = loweredBounds(this.#home, display, form())
    this.#end = end
    this.#state = 'lowering'
    this.#inUse = false
    const travels = !atOnce() && hasRoomAbove(end, display, displays.all())
    const top = raisedTop(end.height, display)
    window.hide()
    window.float()
    window.setBounds(travels ? { ...end, y: top } : end)
    window.present()
    if (travels) this.#travel({ to: end.y, fullWay: end.y - top }, () => { this.#arrive() })
    else this.#arrive()
  }

  #lowerAgain(): void {
    const { window, onSummon } = this.#options
    const { y, height } = this.#end ?? window.bounds()
    onSummon()
    this.#state = 'lowering'
    window.present()
    const top = this.#display === null ? y - height : raisedTop(height, this.#display)
    this.#travel({ to: y, fullWay: y - top }, () => {
      if (this.#isOrdinary) this.#stayOrdinary()
      else this.#arrive()
    })
  }

  /** The ordinary window is back in its place. It need not be hidden for that: it does not jump. */
  #stayOrdinary(): void {
    this.#options.window.becomeOrdinary()
    this.#state = 'ordinary'
  }

  #arrive(): void {
    this.#state = 'lowered'
    // An app that was in use all along is not reported to come.
    if (this.#options.window.isAppActive()) this.#inUse = true
    this.#options.window.settle()
  }

  #park(): void {
    this.#becomeOrdinary()
    this.#leave()
  }

  /** The window is hidden by now; the keyboard goes to the app that had it before. */
  #leave(): void {
    const { window } = this.#options
    this.#state = 'parked'
    if (window.isAppActive()) window.handBack()
  }

  /** Hidden first, so that nobody sees the window jump. */
  #becomeOrdinary(): void {
    const { window } = this.#options
    this.#stopTravel()
    this.#endGrace()
    const home = this.#homeAfterwards()
    window.hide()
    window.becomeOrdinary()
    // From here on its bounds are the user's again and may be saved.
    this.#state = 'parked'
    window.setBounds(this.#reachable(home))
  }

  #reachable(bounds: Rect): Rect {
    const [primary, ...others] = this.#options.displays.all()
    return keepReachable(bounds, [primary.workArea, ...others.map(({ workArea }) => workArea)], this.#options.form())
  }

  /** The place is the old one. The size is, too, unless the user has changed it while the monitor was down. */
  #homeAfterwards(): Rect {
    const now = this.#options.window.bounds()
    const home = this.#home ?? now
    const isResized = this.#end !== null && (now.width !== this.#end.width || now.height !== this.#end.height)
    return isResized ? { ...home, width: now.width, height: now.height } : home
  }

  #travel({ to, fullWay }: { readonly to: number; readonly fullWay: number }, onArrival: () => void): void {
    this.#stopTravel()
    const { window, now } = this.#options
    const travel = new Travel({ from: window.bounds().y, to, fullWay, start: now() })
    this.#travelTimer = setInterval(() => {
      const t = now()
      window.moveTo(window.bounds().x, travel.at(t))
      if (!travel.isDone(t)) return
      this.#stopTravel()
      onArrival()
    }, STEP_MS)
  }

  #stopTravel(): void {
    if (this.#travelTimer !== null) clearInterval(this.#travelTimer)
    this.#travelTimer = null
  }

  #endGrace(): void {
    if (this.#graceTimer !== null) clearTimeout(this.#graceTimer)
    this.#graceTimer = null
  }

  #stopWaiting(): void {
    if (this.#preparation === null) return
    clearTimeout(this.#preparation)
    this.#preparation = null
    this.#options.window.stopRelease()
  }
}

const isSameRect = (a: Rect, b: Rect | undefined): boolean => a.x === b?.x && a.y === b.y && a.width === b.width && a.height === b.height
