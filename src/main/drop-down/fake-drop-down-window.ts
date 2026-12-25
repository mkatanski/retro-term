import type { Rect } from '../../renderer/chassis/layout'
import type { DropDownWindow } from './drop-down'

/** Stands in for the window in tests: nothing appears, moves or takes the focus, but everything is written down. */
export class FakeDropDownWindow implements DropDownWindow {
  readonly log: string[] = []
  rect: Rect
  visible = false
  active = false
  floating = false
  /** Minimised or in full screen: release() calls back only when released() is called. */
  busy = false
  /** Steps of the travel. */
  moves = 0
  onActiveChange: (active: boolean) => void = () => undefined
  onMove: (rect: Rect) => void = () => undefined
  onFloat: () => void = () => undefined
  #ready: () => void = () => undefined

  constructor(rect: Rect) {
    this.rect = rect
  }

  bounds(): Rect {
    return this.rect
  }

  setBounds(bounds: Rect): void {
    this.log.push(`place ${bounds.x},${bounds.y} ${bounds.width}x${bounds.height}`)
    this.#move(bounds)
  }

  moveTo(x: number, y: number): void {
    this.moves++
    this.#move({ ...this.rect, x, y })
  }

  isInFront(): boolean {
    return this.visible && this.active
  }

  isAppActive(): boolean {
    return this.active
  }

  isVisible(): boolean {
    return this.visible
  }

  release(ready: () => void): void {
    if (!this.busy) {
      ready()
      return
    }
    this.log.push('release')
    this.#ready = ready
  }

  stopRelease(): void {
    this.#ready = () => undefined
  }

  float(): void {
    this.log.push('float over other apps')
    this.floating = true
    this.onFloat()
  }

  travel(): void {
    this.log.push('travel')
  }

  settle(): void {
    this.log.push('settle')
  }

  becomeOrdinary(): void {
    this.log.push('ordinary')
    this.floating = false
  }

  present(): void {
    this.log.push('present')
    this.show()
  }

  hide(): void {
    this.log.push('hide')
    this.visible = false
  }

  handBack(): void {
    this.log.push('hand back')
    this.leave()
  }

  /** The window is there and in use, without anybody having asked for it. */
  show(): void {
    this.visible = true
    this.come()
  }

  /** The user switches to the app. */
  come(): void {
    this.#setActive(true)
  }

  /** The user switches to another app. */
  leave(): void {
    this.#setActive(false)
  }

  /** The window has come out of the Dock or of full screen. */
  released(): void {
    this.#ready()
  }

  #setActive(active: boolean): void {
    if (active === this.active) return
    this.active = active
    this.onActiveChange(active)
  }

  #move(rect: Rect): void {
    this.rect = rect
    this.onMove(rect)
  }
}
