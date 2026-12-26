import { describe, expect, it } from 'vitest'
import { computeLayout } from '../layout'
import { DRAWER_FLOATS, drawerPlace, drawerRegion, packDrawer } from './drawer-uniforms'
import { targetSize } from './bake-state'

const WINDOW = { width: 1728, height: 1117 }
const layout = computeLayout(WINDOW, { mode: 'full-screen', size: 1 })
const { drawer } = layout
if (drawer === null) throw new Error('No drawer in full screen')

describe('CTRL-11 the drawer in device px', () => {
  it('stands at the lower edge when it is out, and just below it when it is in', () => {
    const { x, y, width, height } = drawerPlace(drawer, 2, 1)
    expect([x, y, width, height]).toEqual([drawer.place.x * 2, drawer.place.y * 2, drawer.place.width * 2, drawer.place.height * 2])
    expect(drawerPlace(drawer, 2, 0).y).toBe(WINDOW.height * 2)
  })

  it('moves by whole px on every kind of display', () => {
    for (const dpr of [1, 1.5, 2]) {
      for (const out of [0.123, 0.5, 0.987]) for (const value of Object.values(drawerPlace(drawer, dpr, out))) expect(value % 1).toBe(0)
    }
  })

  it('changes nothing of the canvas but itself and its shadow', () => {
    const canvas = targetSize(layout, 2)
    const region = drawerRegion(layout, drawer, 2, 1, canvas)
    if (region === null) throw new Error('No region')
    expect(region.y).toBeGreaterThan(canvas.height * 0.8)
    expect([region.x + region.width <= canvas.width, region.y + region.height]).toEqual([true, canvas.height])
    // The shadow comes before the drawer does.
    expect(drawerRegion(layout, drawer, 2, 0, canvas)?.height).toBeGreaterThan(0)
    expect(drawerRegion(layout, drawer, 2, 0, { width: 10, height: 10 })).toBeNull()
  })

  it('fills the uniform of its shader', () => {
    const data = new Float32Array(DRAWER_FLOATS).fill(Number.NaN)
    packDrawer(data, layout, drawer, 2, 0.5)
    expect([...data].every(Number.isFinite)).toBe(true)
    expect(data[11]).toBe(0.5)
    expect(() => { packDrawer(new Float32Array(3), layout, drawer, 2, 1) }).toThrow('12 floats')
  })
})
