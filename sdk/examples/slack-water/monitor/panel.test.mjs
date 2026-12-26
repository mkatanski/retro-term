import { describe, expect, it } from 'vitest'
import { generator } from '../harbour/generator.mjs'
import { createMonitor } from '../testing/monitors.mjs'
import { quiet, ship, viewOf } from '../testing/worlds.mjs'
import { dialScene, lampsFor, valuesFor } from './panel.mjs'

const COVERS = ['help', 'pause', 'report']
const WARNING = { kind: 'near', ships: ['K', 'M'], in: 3, miles: 0.8, aground: false }
const world = quiet([ship('K'), ship('M', { x: 4 })], { warnings: [WARNING] })

describe('SW-43 the tube is that of an old radar', () => {
  it('is P7 as long as the game runs', () => {
    for (const cover of [null, ...COVERS]) expect(valuesFor(viewOf(world, { cover })).phosphor).toBe('p7')
  })
})

describe('SW-43 the picture sags as the generator works harder', () => {
  it('has the load of the generator, and none while nobody sees it', () => {
    expect(valuesFor(viewOf(world)).load).toBeCloseTo(generator(world) / 100)
    expect(valuesFor(viewOf({ ...world, heat: 50 })).load).toBeCloseTo(0.76)
    for (const cover of COVERS) expect(valuesFor(viewOf(world, { cover })).load).toBeNull()
  })

  it('is never more than the monitor takes', () => {
    const full = quiet('ABCDEFGH'.split('').map((letter) => ship(letter)), { heat: 95 })
    const { tell } = createMonitor()
    tell('monitor.set', valuesFor(viewOf(full)))
    expect(valuesFor(viewOf(full)).load).toBe(1)
  })
})

describe('SW-46 the idle screen of the monitor', () => {
  it('never comes in a watch, and otherwise when the user wants it', () => {
    expect(valuesFor(viewOf(world)).idleMinutes).toBe(0)
    for (const cover of COVERS) expect(valuesFor(viewOf(world, { cover })).idleMinutes).toBeNull()
  })
})

describe('SW-43 the red lamp', () => {
  it('is on while there is a warning on the screen, and only then', () => {
    expect(lampsFor(viewOf(world))).toEqual({ fault: 1 })
    expect(lampsFor(viewOf({ ...world, warnings: [] }))).toEqual({ fault: 0 })
    for (const cover of COVERS) expect(lampsFor(viewOf(world, { cover }))).toEqual({ fault: 0 })
  })
})

describe('SW-43 a dial for the generator', () => {
  it('shows the percent of the text, over the bar of the text', () => {
    const area = { col: 44, row: 17, cols: 36, rows: 4 }
    const scene = dialScene(viewOf({ ...world, heat: 45 }), area)
    expect(scene).toMatchObject({ area, opaque: true })
    expect(scene.elements.find(({ type }) => type === 'gauge')).toMatchObject({ value: 71, min: 0, max: 100 })
    // The text beneath is hidden, so its number has to be in the scene.
    const [name, percent] = scene.elements.filter(({ type }) => type === 'text')
    expect([name.text, percent.text.trim()]).toEqual(['GENERATOR', '71 %'])
    // In the same row as in the text, one behind the other, and the dial fits beside them into the four rows.
    expect([name.at, percent.at[1]]).toEqual([[0, 1], 1])
    expect(percent.at[0]).toBeGreaterThanOrEqual(name.text.length)
    const { center: [col, row], radius } = scene.elements.find(({ type }) => type === 'gauge')
    // A radius counts rows, which are some 2.65 times as high as a column is wide.
    expect(col - radius * 2.65).toBeGreaterThan(percent.at[0] + percent.text.length)
    expect(col + radius * 2.65).toBeLessThan(area.cols)
    expect(row - radius).toBeGreaterThanOrEqual(0)
    expect(row + radius * Math.SQRT1_2).toBeLessThanOrEqual(area.rows)
    createMonitor().tell('scene.show', { id: 'dial', ...scene })
  })
})
