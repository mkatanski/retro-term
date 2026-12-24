import { describe, expect, it } from 'vitest'
import { computeLayout } from '../layout'
import { createBakeState, targetSize } from './bake-state'

describe('createBakeState', () => {
  const layout = computeLayout({ width: 1283, height: 861 })

  it('CHASSIS-06 asks for one bake after the first resize, then none', () => {
    const state = createBakeState()
    expect(state.takeBake()).toBe(false)
    expect(state.resize(layout, 2)).toBe(true)
    expect(state.takeBake()).toBe(true)
    expect(state.takeBake()).toBe(false)
  })

  it('CHASSIS-06 does not bake again for the same size and DPR, even from a new layout object', () => {
    const state = createBakeState()
    state.resize(layout, 2)
    state.takeBake()
    expect(state.resize(computeLayout({ width: 1283, height: 861 }), 2)).toBe(false)
    expect(state.takeBake()).toBe(false)
  })

  it('CHASSIS-06 bakes again when the size or the DPR changes', () => {
    const state = createBakeState()
    state.resize(layout, 2)
    state.takeBake()
    expect(state.resize(computeLayout({ width: 1284, height: 861 }), 2)).toBe(true)
    expect(state.takeBake()).toBe(true)
    expect(state.resize(computeLayout({ width: 1284, height: 861 }), 1)).toBe(true)
    expect(state.takeBake()).toBe(true)
  })

  it('CHASSIS-06 can be told to bake again, as after a lost texture', () => {
    const state = createBakeState()
    state.resize(layout, 2)
    state.takeBake()
    state.invalidate()
    expect(state.takeBake()).toBe(true)
  })
})

describe('targetSize', () => {
  it('is the window in whole device px, never empty', () => {
    expect(targetSize(layout1283(), 2)).toEqual({ width: 2566, height: 1722 })
    expect(targetSize(computeLayout({ width: 720.4, height: 480.6 }), 1.5)).toEqual({ width: 1081, height: 721 })
    expect(targetSize(computeLayout({ width: 0, height: 0 }), 2)).toEqual({ width: 2, height: 2 })
  })
})

function layout1283(): ReturnType<typeof computeLayout> {
  return computeLayout({ width: 1283, height: 861 })
}
