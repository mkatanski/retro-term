import type { Rect } from '../../renderer/chassis/layout'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DropDown, GRACE_MS, PREPARE_LIMIT_MS } from './drop-down'
import { FakeDropDownWindow } from './fake-drop-down-window'
import type { DisplayArea } from './lowered-place'
import { LOWER_SECONDS } from './travel'

const LAPTOP: DisplayArea = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, workArea: { x: 0, y: 38, width: 1728, height: 1010 } }
const MONITOR: DisplayArea = { id: 2, bounds: { x: 1728, y: 0, width: 2560, height: 1440 }, workArea: { x: 1728, y: 25, width: 2560, height: 1415 } }
const HOME: Rect = { x: 200, y: 150, width: 1000, height: 700 }
const LOWERED: Rect = { x: 364, y: 38, width: 1000, height: 700 }

describe('DropDown', () => {
  let window: FakeDropDownWindow
  let displays: [DisplayArea, ...DisplayArea[]]
  let pointerOn: DisplayArea
  let hides: boolean
  let atOnce: boolean
  let dropDown: DropDown
  let summons: number

  beforeEach(() => {
    vi.useFakeTimers()
    window = new FakeDropDownWindow(HOME)
    displays = [LAPTOP, MONITOR]
    pointerOn = LAPTOP
    hides = true
    atOnce = false
    summons = 0
    dropDown = new DropDown({
      window,
      displays: { all: () => displays, underPointer: () => pointerOn },
      form: () => ({ mode: 'housing', size: 1 }),
      hidesOnLeave: () => hides,
      atOnce: () => atOnce,
      now: () => performance.now() / 1000,
      onSummon: () => { summons += 1 },
    })
    window.onActiveChange = (active) => {
      if (active) dropDown.appCame()
      else dropDown.appLeft()
    }
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const travel = (): void => { vi.advanceTimersByTime(LOWER_SECONDS * 1000 + 20) }
  /** Down or up, and long enough for everything to have come to rest. */
  const lower = (): void => {
    dropDown.press()
    vi.advanceTimersByTime(Math.max(GRACE_MS, LOWER_SECONDS * 1000) + 50)
  }

  describe('DROP-01 lowering and raising', () => {
    it('comes down over another app, with the keyboard, and goes up again', () => {
      dropDown.press()
      expect(window.log).toEqual(['hide', 'float over other apps', 'place 364,-700 1000x700', 'present'])
      expect(window.active).toBe(true)
      travel()
      expect(window.rect).toEqual(LOWERED)
      expect(window.log.at(-1)).toBe('settle')
      expect(vi.getTimerCount()).toBe(0)

      window.log.length = 0
      dropDown.press()
      expect(window.log).toEqual(['travel'])
      expect(window.visible).toBe(true)
      travel()
      expect(window.log).toEqual(['travel', 'hide', 'ordinary', 'place 200,150 1000x700', 'hand back'])
      expect(window.active).toBe(false)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('RADAR-03 tells when it is wanted, also when it turns round, but not when it goes', () => {
      dropDown.press()
      expect(summons).toBe(1)
      travel()
      dropDown.press()
      expect(summons).toBe(1)
      vi.advanceTimersByTime(50)
      dropDown.press()
      expect(summons).toBe(2)
    })

    it('comes down on the display with the pointer', () => {
      pointerOn = MONITOR
      lower()
      expect(window.rect).toEqual({ x: 2508, y: 25, width: 1000, height: 700 })
      dropDown.press()
      vi.advanceTimersByTime(200)
      expect(window.rect.y).toBeLessThan(-100)
      expect(window.rect.x).toBe(2508)
    })

    it('works again and again', () => {
      for (let i = 0; i < 3; i++) {
        lower()
        expect(window.rect).toEqual(LOWERED)
        lower()
        expect(window.rect).toEqual(HOME)
        expect(window.visible).toBe(false)
      }
    })

    it('goes away when it is in front already, and comes down with the next press', () => {
      window.show()
      const seen: number[] = []
      window.onMove = ({ y }) => seen.push(y)
      dropDown.press()
      vi.advanceTimersByTime(150)
      // It is not hidden before it is out of sight: the user sees it go.
      expect(window.log).toEqual(['travel'])
      expect(window.visible).toBe(true)
      expect(window.rect.y).toBeLessThan(HOME.y)
      expect(window.rect.x).toBe(HOME.x)
      travel()
      expect(seen.slice(0, -1)).toEqual(seen.slice(0, -1).sort((one, other) => other - one))
      expect(seen.at(-2)).toBe(-HOME.height)
      expect(window.log).toEqual(['travel', 'hide', 'ordinary', 'place 200,150 1000x700', 'hand back'])
      expect([window.visible, window.active, dropDown.holdsWindow]).toEqual([false, false, false])
      expect(summons).toBe(0)
      expect(vi.getTimerCount()).toBe(0)

      lower()
      expect(window.rect).toEqual(LOWERED)
      expect([window.visible, window.active]).toEqual([true, true])
      dropDown.press()
      travel()
      expect([window.visible, window.active]).toEqual([false, false])
      expect(window.rect).toEqual(HOME)
    })

    it('called back on its way out, the ordinary window is there again, in its place', () => {
      window.show()
      dropDown.press()
      vi.advanceTimersByTime(150)
      dropDown.press()
      travel()
      expect(window.rect).toEqual(HOME)
      expect([window.visible, window.active, window.floating, dropDown.holdsWindow]).toEqual([true, true, false, false])
      expect(window.log).not.toContain('hide')
      expect(vi.getTimerCount()).toBe(0)
      window.leave()
      travel()
      expect(window.visible).toBe(true)
    })

    it('an ordinary window called back stays, even when the user is in another app before it has arrived', () => {
      window.show()
      dropDown.press()
      vi.advanceTimersByTime(150)
      dropDown.press()
      vi.advanceTimersByTime(20)
      window.leave()
      travel()
      expect(window.rect).toEqual(HOME)
      expect([window.visible, dropDown.holdsWindow]).toEqual([true, false])
    })

    it('comes down over another app when its window is to be seen behind that', () => {
      window.show()
      window.leave()
      lower()
      expect(window.log.slice(0, 2)).toEqual(['hide', 'float over other apps'])
      expect(window.rect).toEqual(LOWERED)
      expect(window.active).toBe(true)
    })

    it('goes up without calling anybody to the front when the user is in another app by then', () => {
      hides = false
      lower()
      window.leave()
      window.log.length = 0
      dropDown.press()
      travel()
      expect(window.log).toEqual(['travel', 'hide', 'ordinary', 'place 200,150 1000x700'])
      expect(window.visible).toBe(false)
    })
  })

  describe('DROP-03 travel', () => {
    it('moves over time as computed', () => {
      dropDown.press()
      vi.advanceTimersByTime(LOWER_SECONDS * 500 + 4)
      const halfway = window.rect.y
      expect(halfway).toBeGreaterThan(-700 + 738 * 0.84)
      expect(halfway).toBeLessThan(38)
      expect(window.moves).toBeGreaterThan(8)
      vi.advanceTimersByTime(LOWER_SECONDS * 500 - 20)
      expect(window.log).not.toContain('settle')
      vi.advanceTimersByTime(30)
      expect(window.rect).toEqual(LOWERED)
    })

    it('is there at once with reduced motion, and gone at once', () => {
      atOnce = true
      dropDown.press()
      expect(window.rect).toEqual(LOWERED)
      expect(window.log).toEqual(['hide', 'float over other apps', 'place 364,38 1000x700', 'present', 'settle'])
      expect(window.moves).toBe(0)
      dropDown.press()
      expect(window.visible).toBe(false)
      expect(window.moves).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('does not travel over a display that stands above this one', () => {
      displays = [LAPTOP, { ...MONITOR, bounds: { x: 0, y: -1440, width: 2560, height: 1440 } }]
      dropDown.press()
      expect(window.rect).toEqual(LOWERED)
      dropDown.press()
      expect(window.visible).toBe(false)
      expect(window.moves).toBe(0)
    })

    it('turns round when the key is pressed on the way down, from where it is', () => {
      dropDown.press()
      vi.advanceTimersByTime(48)
      const { y } = window.rect
      dropDown.press()
      vi.advanceTimersByTime(8)
      expect(Math.abs(window.rect.y - y)).toBeLessThan(60)
      travel()
      expect(window.visible).toBe(false)
      expect(window.rect).toEqual(HOME)
    })

    it('turns round when the key is pressed on the way up, and has the keyboard', () => {
      lower()
      dropDown.press()
      vi.advanceTimersByTime(100)
      dropDown.press()
      expect(window.log.at(-1)).toBe('present')
      travel()
      expect(window.rect).toEqual(LOWERED)
      expect(window.visible).toBe(true)
      expect(window.active).toBe(true)
    })

    it('survives a nervous user', () => {
      for (let i = 0; i < 25; i++) {
        dropDown.press()
        vi.advanceTimersByTime(30)
      }
      travel()
      expect(window.rect).toEqual(LOWERED)
      dropDown.press()
      travel()
      expect(window.rect).toEqual(HOME)
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('DROP-02 the ordinary window', () => {
    it('is not held outside of the drop-down, so its bounds may be saved', () => {
      expect(dropDown.holdsWindow).toBe(false)
      dropDown.press()
      expect(dropDown.holdsWindow).toBe(true)
      travel()
      expect(dropDown.holdsWindow).toBe(true)
      dropDown.press()
      expect(dropDown.holdsWindow).toBe(true)
      travel()
      expect(dropDown.holdsWindow).toBe(false)
    })

    it('only ever sees places of the ordinary window while it is not held', () => {
      const saved: Rect[] = []
      window.onMove = (rect) => { if (!dropDown.holdsWindow) saved.push(rect) }
      lower()
      lower()
      expect(saved).toEqual([HOME])
    })

    it('comes back to its old place with a click in the Dock', () => {
      lower()
      lower()
      window.log.length = 0
      dropDown.showOrdinary()
      expect(window.log).toEqual(['present'])
      expect(window.rect).toEqual(HOME)
      expect(window.visible).toBe(true)
    })

    it('comes back when the user switches to the app and there is nothing to see', () => {
      lower()
      lower()
      window.come()
      expect(window.visible).toBe(true)
      expect(window.rect).toEqual(HOME)
    })

    it('is what a second start shows, even while the monitor is down or on its way', () => {
      for (const wait of [0, 100, 600]) {
        window.leave()
        dropDown.press()
        vi.advanceTimersByTime(wait)
        dropDown.showOrdinary()
        expect(window.rect).toEqual(HOME)
        expect(window.visible).toBe(true)
        expect(window.floating).toBe(false)
        expect(dropDown.holdsWindow).toBe(false)
        expect(vi.getTimerCount()).toBe(0)
      }
    })

    it('fits the size to a smaller display without changing that of the ordinary window', () => {
      window.rect = { x: 1800, y: 100, width: 2200, height: 1200 }
      lower()
      expect(window.rect).toEqual({ x: 0, y: 38, width: 1728, height: 1010 })
      lower()
      expect(window.rect).toEqual({ x: 1800, y: 100, width: 2200, height: 1200 })
    })

    it('keeps a size the user has given it while it was down', () => {
      lower()
      window.rect = { ...window.rect, width: 1200, height: 800 }
      lower()
      expect(window.rect).toEqual({ x: 200, y: 150, width: 1200, height: 800 })
    })

    it('goes up from where the user has dragged it', () => {
      lower()
      window.rect = { ...LOWERED, x: 600, y: 200 }
      dropDown.press()
      vi.advanceTimersByTime(8)
      expect(window.rect.x).toBe(600)
      expect(window.rect.y).toBeGreaterThan(150)
      travel()
      expect(window.rect).toEqual(HOME)
    })
  })

  describe('DROP-04 leaving', () => {
    it('goes up when another app is used, and does not disturb that app', () => {
      lower()
      window.leave()
      travel()
      expect(window.visible).toBe(false)
      expect(window.log).not.toContain('hand back')
    })

    it('stays when that is turned off', () => {
      hides = false
      lower()
      window.leave()
      travel()
      expect(window.visible).toBe(true)
      expect(window.rect).toEqual(LOWERED)
    })

    it('goes up from the middle of the way down, too', () => {
      dropDown.press()
      vi.advanceTimersByTime(50)
      window.leave()
      vi.advanceTimersByTime(GRACE_MS)
      travel()
      expect(window.visible).toBe(false)
      expect(window.rect).toEqual(HOME)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('stays when the app is out of use for a moment only, just after it has come', () => {
      dropDown.press()
      window.leave()
      vi.advanceTimersByTime(50)
      window.come()
      vi.advanceTimersByTime(2 * GRACE_MS)
      expect(window.rect).toEqual(LOWERED)
      expect(window.visible).toBe(true)
      window.leave()
      travel()
      expect(window.visible).toBe(false)
    })

    it('is not chased away by the change of the app that lowering itself causes', () => {
      // In use, with nothing to be seen.
      window.show()
      window.visible = false
      window.onFloat = () => { dropDown.appLeft() }
      lower()
      expect(window.rect).toEqual(LOWERED)
      expect(window.visible).toBe(true)
      window.leave()
      travel()
      expect(window.visible).toBe(false)
    })

    it('leaves an ordinary window alone', () => {
      window.show()
      window.leave()
      travel()
      expect(window.log).toEqual([])
      expect(window.visible).toBe(true)
    })

    it('raise() sends it up like the key, and does nothing when it is not down', () => {
      dropDown.raise()
      expect(window.log).toEqual([])
      lower()
      expect(dropDown.isDown).toBe(true)
      dropDown.raise()
      expect(dropDown.isDown).toBe(false)
      travel()
      expect(window.rect).toEqual(HOME)
    })
  })

  describe('minimised and full-screen windows', () => {
    it('waits until the window has come out', () => {
      window.busy = true
      dropDown.press()
      expect(window.log).toEqual(['release'])
      expect(dropDown.holdsWindow).toBe(false)
      vi.advanceTimersByTime(700)
      window.released()
      travel()
      expect(window.rect).toEqual(LOWERED)
    })

    it('a second press before that calls it off', () => {
      window.busy = true
      dropDown.press()
      dropDown.press()
      window.released()
      travel()
      expect(window.floating).toBe(false)
      expect(window.visible).toBe(false)
      expect(window.rect).toEqual(HOME)
      window.busy = false
      lower()
      expect(window.rect).toEqual(LOWERED)
    })

    it('a third press wants it again', () => {
      window.busy = true
      for (let i = 0; i < 3; i++) dropDown.press()
      window.released()
      travel()
      expect(window.log.filter((entry) => entry === 'release')).toHaveLength(1)
      expect(window.rect).toEqual(LOWERED)
    })

    it('gives up on a window that never comes out', () => {
      window.busy = true
      dropDown.press()
      vi.advanceTimersByTime(PREPARE_LIMIT_MS)
      window.released()
      expect(window.floating).toBe(false)
      window.busy = false
      lower()
      expect(window.rect).toEqual(LOWERED)
    })

    it('a click in the Dock meanwhile shows the ordinary window and nothing comes down later', () => {
      window.busy = true
      dropDown.press()
      dropDown.showOrdinary()
      window.released()
      travel()
      expect(window.floating).toBe(false)
      expect(window.visible).toBe(true)
      expect(window.rect).toEqual(HOME)
    })
  })

  it('DROP-01 in front in full screen, it comes out of that and goes away', () => {
    window.show()
    window.busy = true
    dropDown.press()
    expect(window.log).toEqual(['release'])
    window.released()
    travel()
    expect([window.visible, window.active, window.floating]).toEqual([false, false, false])
    expect(window.rect).toEqual(HOME)
  })

  it('DROP-01 called off, it leaves the user in the app whose own full screen it has ended', () => {
    window.show()
    window.busy = true
    dropDown.press()
    dropDown.press()
    window.released()
    travel()
    expect(window.visible).toBe(true)
    expect(window.active).toBe(true)
    expect(window.floating).toBe(false)
  })

  it('DROP-01 comes with the first press when Cmd+H had put it away', () => {
    hides = false
    lower()
    window.visible = false
    window.leave()
    dropDown.press()
    travel()
    expect(window.active).toBe(true)
    expect(window.visible).toBe(true)
    expect(window.rect).toEqual(LOWERED)
    expect(dropDown.isDown).toBe(true)
    dropDown.press()
    travel()
    expect(window.visible).toBe(false)
    expect(window.rect).toEqual(HOME)
  })

  describe('displays that come and go', () => {
    it('moves to the display with the pointer when its own is gone', () => {
      pointerOn = MONITOR
      lower()
      displays = [LAPTOP]
      pointerOn = LAPTOP
      dropDown.displaysChanged()
      expect(window.rect).toEqual(LOWERED)
      dropDown.press()
      travel()
      expect(window.rect).toEqual(HOME)
    })

    it('arrives at once when that happens on the way down, and is gone at once on the way up', () => {
      pointerOn = MONITOR
      dropDown.press()
      vi.advanceTimersByTime(50)
      displays = [LAPTOP]
      pointerOn = LAPTOP
      dropDown.displaysChanged()
      expect(window.rect).toEqual(LOWERED)
      expect(vi.getTimerCount()).toBe(0)

      dropDown.press()
      vi.advanceTimersByTime(50)
      dropDown.displaysChanged()
      expect(window.visible).toBe(false)
      expect(window.rect).toEqual(HOME)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('takes a new resolution of its display', () => {
      lower()
      const smaller = { id: 1, bounds: { x: 0, y: 0, width: 1200, height: 800 }, workArea: { x: 0, y: 25, width: 1200, height: 775 } }
      displays = [smaller]
      dropDown.displaysChanged()
      expect(window.rect).toEqual({ x: 100, y: 25, width: 1000, height: 700 })
    })

    it('has its own size again when it moves on to a larger display', () => {
      window.rect = { x: 1800, y: 100, width: 2200, height: 1200 }
      lower()
      expect(window.rect.width).toBe(1728)
      displays = [MONITOR]
      pointerOn = MONITOR
      dropDown.displaysChanged()
      expect(window.rect).toEqual({ x: 1908, y: 25, width: 2200, height: 1200 })
      lower()
      expect(window.rect).toEqual({ x: 1800, y: 100, width: 2200, height: 1200 })
    })

    it('stays where the user has put it when only another display changes', () => {
      lower()
      window.rect = { ...LOWERED, x: 10 }
      displays = [LAPTOP]
      dropDown.displaysChanged()
      expect(window.rect.x).toBe(10)
    })

    it('leaves an ordinary window an ordinary one that is on its way back', () => {
      window.show()
      dropDown.press()
      vi.advanceTimersByTime(150)
      dropDown.press()
      displays = [{ ...LAPTOP, bounds: { ...LAPTOP.bounds, width: 1512 }, workArea: { ...LAPTOP.workArea, width: 1512 } }]
      dropDown.displaysChanged()
      expect(window.rect).toEqual(HOME)
      expect([window.visible, dropDown.holdsWindow, dropDown.isDown]).toEqual([true, false, false])
      expect(vi.getTimerCount()).toBe(0)
    })

    it('finds a place for the ordinary window when its display is gone', () => {
      window.rect = { x: 2000, y: 100, width: 1000, height: 700 }
      lower()
      displays = [LAPTOP]
      dropDown.displaysChanged()
      lower()
      expect(window.rect).toEqual({ x: 364, y: 193, width: 1000, height: 700 })
    })
  })

  it('brings an ordinary window back whose display is gone, and leaves any other alone', () => {
    window.show()
    dropDown.displaysChanged()
    expect(window.log).toEqual([])
    window.rect = { x: 2000, y: 100, width: 1000, height: 700 }
    displays = [LAPTOP]
    dropDown.displaysChanged()
    expect(window.log).toEqual(['place 364,193 1000x700'])
  })

  it('stops with the window', () => {
    dropDown.press()
    dropDown.dispose()
    window.log.length = 0
    travel()
    dropDown.press()
    dropDown.showOrdinary()
    dropDown.displaysChanged()
    dropDown.appLeft()
    expect(window.log).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})
