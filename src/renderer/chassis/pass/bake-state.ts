import type { ChassisLayout, Size } from '../layout'

/** Size of the chassis textures: the window in whole device px. */
export function targetSize(layout: ChassisLayout, dpr: number): Size {
  return {
    width: Math.max(1, Math.round(layout.window.width * dpr)),
    height: Math.max(1, Math.round(layout.window.height * dpr)),
  }
}

export interface BakeState {
  /** True when the size or DPR differs from the last call, so the textures must be rebuilt. */
  resize(layout: ChassisLayout, dpr: number): boolean
  /** True once after every change: the caller bakes exactly then. */
  takeBake(): boolean
  invalidate(): void
}

/** Decides when the body has to be baked again: only when the window size or the DPR changed. */
export function createBakeState(): BakeState {
  let key = ''
  let pending = false
  return {
    resize(layout, dpr) {
      const next = `${layout.window.width}x${layout.window.height}@${dpr}`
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
