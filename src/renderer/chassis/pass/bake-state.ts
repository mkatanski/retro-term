import type { ChassisPlan, Size } from '../layout'

/** Size of the chassis textures: the window, or the drawer, in whole device px. */
export function targetSize(layout: ChassisPlan, dpr: number): Size {
  return {
    width: Math.max(1, Math.round(layout.window.width * dpr)),
    height: Math.max(1, Math.round(layout.window.height * dpr)),
  }
}

export interface BakeState {
  /** True when the size, the form or the DPR differs from the last call, so the textures must be rebuilt. */
  resize(layout: ChassisPlan, dpr: number): boolean
  /** True once after every change: the caller bakes exactly then. */
  takeBake(): boolean
  invalidate(): void
}

/** Decides when the body has to be baked again: only when the window, the form of the chassis or the DPR changed. */
export function createBakeState(): BakeState {
  let key = ''
  let pending = false
  return {
    resize(layout, dpr) {
      const { window, scale, body, recess } = layout
      const next = [window.width, window.height, scale, body.width, body.height, recess.x, recess.y, dpr].join()
      if (next === key) return false
      key = next
      pending = true
      return true
    },
    takeBake() {
      const bake = pending
      pending = false
      return bake
    },
    invalidate() {
      if (key !== '') pending = true
    },
  }
}
