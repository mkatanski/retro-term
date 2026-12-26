import type { ChassisLayout, ChassisMode, Rect } from '../chassis/layout'

export const OUT_SECONDS = 0.24
export const IN_SECONDS = 0.18
/** It waits this long for a pointer that has slipped off it. */
export const LINGER_SECONDS = 0.5
/** Around the drawer, reference px: near is over it. */
const MARGIN = 14

interface Point {
  readonly x: number
  readonly y: number
}

export interface DrawerOptions {
  readonly now: () => number
  readonly layout: () => ChassisLayout
  /** One of its controls has the keyboard or is being turned. */
  readonly isInUse: () => boolean
  /** Nothing slides: it is there, or it is not. */
  readonly isStill: () => boolean
  readonly onChange: () => void
}

/**
 * When the controls come out of the lower edge, where the chassis has no housing (CTRL-11). In full screen the pointer
 * brings them. In a compact window it must not: there it passes that edge on its way to other windows.
 */
export interface ControlDrawer {
  /** Where the pointer is, CSS px in the window, or null when it has left; `isPressed` while a button is held. */
  readonly pointer: (at: Point | null, isPressed: boolean) => void
  /** Somebody wants the controls. */
  summon(): void
  /** Somebody types, or is done with the controls. The pointer brings it back only when it has been away. */
  readonly dismiss: () => void
  /** Out, or on its way. */
  readonly isOpen: boolean
  /** How far it is out, 0..1. */
  look(t: number): number
  isMoving(t: number): boolean
  /** When to look again. */
  nextChange(t: number): number
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value))
const easeOut = (share: number): number => 1 - (1 - share) ** 3

const isNear = ({ x, y }: Point, { x: left, y: top, width }: Rect, margin: number): boolean =>
  x >= left - margin && x < left + width + margin && y >= top - margin

export function createDrawer({ now, layout, isInUse, isStill, onChange }: DrawerOptions): ControlDrawer {
  let mode: ChassisMode = layout().mode
  let isOpen = false
  /** The way it had made when it last changed its direction, 0..1, and when that was. */
  let turned = { share: 0, at: Number.NEGATIVE_INFINITY }
  let isOver = false
  let isBlocked = false
  let leavesAt: number | null = null

  const shareAt = (t: number): number => {
    if (isStill()) return isOpen ? 1 : 0
    const passed = t - turned.at
    return clamp(turned.share + (isOpen ? passed / OUT_SECONDS : -passed / IN_SECONDS))
  }
  const turn = (open: boolean, t: number): void => {
    leavesAt = null
    if (open === isOpen) return
    turned = { share: shareAt(t), at: t }
    isOpen = open
    onChange()
  }
  /** Another form of the chassis has another drawer, or none. */
  const follow = (): ChassisLayout => {
    const current = layout()
    if (current.mode !== mode) {
      mode = current.mode
      isOpen = false
      turned = { share: 0, at: Number.NEGATIVE_INFINITY }
      isOver = false
      isBlocked = false
      leavesAt = null
    }
    return current
  }

  return {
    pointer(at, isPressed) {
      const { drawer, screen, scale } = follow()
      // Whatever is dragged goes on; where it ends is seen when the button is let go.
      if (drawer === null || isPressed) return
      const isBelowGlass = at !== null && at.y >= screen.y + screen.height
      isOver = at !== null && isOpen && isNear(at, drawer.place, MARGIN * scale)
      const callsIt = isBelowGlass && mode === 'full-screen'
      if (!isOver && !callsIt) isBlocked = false
      if (callsIt && !isBlocked) {
        isOver = true
        turn(true, now())
      }
    },
    summon() {
      if (follow().drawer === null) return
      isBlocked = false
      // Until the pointer is seen somewhere else.
      isOver = true
      turn(true, now())
    },
    dismiss() {
      follow()
      isBlocked ||= isOver
      isOver = false
      turn(false, now())
    },
    get isOpen() {
      return isOpen
    },
    look(t) {
      follow()
      if (isOpen && !isOver && !isInUse()) {
        leavesAt ??= t + LINGER_SECONDS
        if (t >= leavesAt) turn(false, t)
      } else leavesAt = null
      return easeOut(shareAt(t))
    },
    isMoving: (t) => shareAt(t) !== (isOpen ? 1 : 0),
    nextChange(t) {
      return this.isMoving(t) ? t : leavesAt ?? Number.POSITIVE_INFINITY
    },
  }
}
