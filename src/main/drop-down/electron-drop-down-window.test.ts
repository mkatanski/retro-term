import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Rect } from '../../renderer/chassis/layout'
import { COME_BACK_MS, DockPresence } from '../dock/dock-presence'
import { DropDown, PREPARE_LIMIT_MS, type DropDownWindow } from './drop-down'
import { electronDropDownWindow, type FloatingWindow } from './electron-drop-down-window'

class FakeWindow extends EventEmitter implements FloatingWindow {
  fullScreen = false
  minimized = false
  visible = false
  destroyed = false
  opacity = 1
  rect: Rect = { x: 1, y: 2, width: 3, height: 4 }
  readonly #log: string[]
  constructor(log: string[]) {
    super()
    this.#log = log
  }
  getBounds(): Rect { return this.rect }
  setBounds(bounds: Rect): void {
    this.rect = bounds
    this.#log.push('bounds')
  }
  /** As strict as Electron, which takes -0 for a fraction. */
  setPosition(x: number, y: number): void {
    for (const [index, value] of [x, y].entries()) {
      if (!Number.isInteger(value) || Object.is(value, -0)) throw new TypeError(`Error processing argument at index ${index}, conversion failure from `)
    }
    this.rect = { ...this.rect, x, y }
    this.#log.push(`position ${x},${y}`)
  }
  isDestroyed(): boolean { return this.destroyed }
  isVisible(): boolean { return this.visible }
  isMinimized(): boolean { return this.minimized }
  isFullScreen(): boolean { return this.fullScreen }
  setFullScreen(on: boolean): void { this.#log.push(`full screen ${on}`) }
  setFullScreenable(on: boolean): void { this.#log.push(`full-screenable ${on}`) }
  setOpacity(opacity: number): void {
    this.opacity = opacity
    this.#log.push(`opacity ${opacity}`)
  }
  setAlwaysOnTop(on: boolean, level = 'normal'): void { this.#log.push(`on top ${on} ${level}`) }
  setVisibleOnAllWorkspaces(on: boolean, options: object): void { this.#log.push(`all spaces ${on} ${JSON.stringify(options)}`) }
  restore(): void { this.#log.push('restore') }
  show(): void {
    this.visible = true
    this.#log.push('show')
  }
  hide(): void {
    this.visible = false
    this.#log.push('hide')
  }
  /** macOS says that the window has come out of the Dock, some time after it was asked for. */
  comeOutOfDock(): void {
    this.minimized = false
    this.visible = true
    this.emit('restore')
  }
}

describe('electronDropDownWindow', () => {
  let log: string[]
  let native: FakeWindow
  let active: boolean
  let window: DropDownWindow
  beforeEach(() => {
    vi.useFakeTimers()
    log = []
    active = false
    native = new FakeWindow(log)
    const app = { isActive: () => active, focus: () => log.push('focus'), hide: () => log.push('hide app') }
    const dock = new DockPresence({ leave: () => log.push('leave Dock'), comeBack: () => log.push('back in Dock') })
    window = electronDropDownWindow(app, native, dock)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('DROP-01 floats on every space and over full-screen apps, for which the app leaves the Dock first', () => {
    window.float()
    expect(log).toEqual([
      'leave Dock', 'full-screenable false', 'all spaces true {"visibleOnFullScreen":true,"skipTransformProcessType":true}', 'on top true pop-up-menu',
    ])
    log.length = 0
    window.present()
    expect(log).toEqual(['show', 'focus'])
    window.settle()
    window.travel()
    expect(log.slice(2)).toEqual(['on top true floating', 'on top true pop-up-menu'])
  })

  it('stays in the Dock while the ordinary window goes up, and when it is called back', () => {
    window.travel()
    window.becomeOrdinary()
    window.present()
    vi.advanceTimersByTime(COME_BACK_MS)
    expect(log.filter((entry) => entry.includes('Dock'))).toEqual([])
  })

  it('DROP-02 takes all of it back, the Dock icon last', () => {
    window.float()
    log.length = 0
    window.becomeOrdinary()
    expect(log).toEqual(['on top false normal', 'all spaces false {"visibleOnFullScreen":false,"skipTransformProcessType":true}', 'full-screenable true'])
    window.handBack()
    vi.advanceTimersByTime(COME_BACK_MS)
    expect(log.slice(3)).toEqual(['hide app', 'back in Dock'])
  })

  it('DROP-03 crosses the edge of the display whenever its frames fall: rounding gives -0 there', () => {
    const display = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, workArea: { x: 0, y: 33, width: 1728, height: 1084 } }
    native.rect = { x: 283, y: 200, width: 1162, height: 705 }
    let late = 0
    const dropDown = new DropDown({
      window, displays: { all: () => [display], underPointer: () => display }, form: () => ({ mode: 'housing', size: 1 }), hidesOnLeave: () => false, atOnce: () => false,
      now: () => (Date.now() + late) / 1000, onSummon: () => undefined,
    })
    for (let press = 0; press < 160; press++) {
      dropDown.press()
      late += press / 20
      vi.advanceTimersByTime(1000)
      expect(native.rect.y).toBe(dropDown.isDown ? 33 : 200)
    }
  })

  it('has the Dock icon back before the ordinary window shows', () => {
    window.float()
    window.becomeOrdinary()
    log.length = 0
    window.present()
    expect(log).toEqual(['back in Dock', 'show', 'focus'])
  })

  it('is in front only when the app is in use and the window can be seen', () => {
    expect(window.isInFront()).toBe(false)
    active = true
    expect(window.isInFront()).toBe(false)
    native.visible = true
    expect(window.isInFront()).toBe(true)
    native.minimized = true
    expect(window.isInFront()).toBe(false)
  })

  describe('release', () => {
    let ready: number
    const release = (): void => {
      ready = 0
      window.release(() => ready++)
    }

    it('is ready at once for an ordinary window', () => {
      release()
      expect(ready).toBe(1)
      expect(log).toEqual([])
    })

    it('waits for the end of full screen', () => {
      native.fullScreen = true
      release()
      expect(log).toEqual(['full screen false'])
      native.emit('leave-full-screen')
      expect(ready).toBe(0)
      native.fullScreen = false
      vi.runAllTimers()
      expect(ready).toBe(1)
    })

    it('takes a minimised window out of the Dock unseen', () => {
      native.minimized = true
      release()
      expect(log).toEqual(['opacity 0', 'restore'])
      native.emit('restore')
      expect(log).toEqual(['opacity 0', 'restore', 'hide', 'opacity 1'])
      expect(ready).toBe(1)
    })
  })

  describe('a minimised window that nobody waits for any more', () => {
    let dropDown: DropDown
    beforeEach(() => {
      const display = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, workArea: { x: 0, y: 38, width: 1728, height: 1010 } }
      dropDown = new DropDown({
        window, displays: { all: () => [display], underPointer: () => display }, form: () => ({ mode: 'housing', size: 1 }), hidesOnLeave: () => true, atOnce: () => true, now: () => 0, onSummon: () => undefined,
      })
      native.minimized = true
      dropDown.press()
    })
    const expectOrdinary = (): void => {
      expect(native.visible).toBe(true)
      expect(native.opacity).toBe(1)
      expect(log.some((entry) => entry.startsWith('on top true'))).toBe(false)
    }

    it('DROP-02 stays when a click in the Dock has asked for it meanwhile', () => {
      dropDown.showOrdinary()
      expect(native.opacity).toBe(1)
      native.comeOutOfDock()
      expectOrdinary()
    })

    it('can be seen when it comes out too late', () => {
      vi.advanceTimersByTime(PREPARE_LIMIT_MS)
      expect(native.opacity).toBe(1)
      native.comeOutOfDock()
      expectOrdinary()
    })

    it('is not touched once it is closed', () => {
      native.destroyed = true
      log.length = 0
      dropDown.dispose()
      vi.runAllTimers()
      expect(log).toEqual([])
    })
  })
})
