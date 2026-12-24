import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { createCellGrid } from '../contracts/cell-grid'
import type { RenderInput } from '../contracts/render'
import { STEADY_SIGNAL } from '../contracts/signal'
import { createPictureMemory, isRestless, type Surroundings } from './picture'

const INPUT: RenderInput = {
  time: 1,
  grid: createCellGrid(4, 2),
  cursor: { col: 0, row: 0, visible: true, style: 'block', blink: true, focused: true, movedAt: 0 },
  settings: DEFAULT_SETTINGS,
  signal: STEADY_SIGNAL,
  leds: { power: 1, activity: 0, fault: 0 },
  controls: { pressedButton: -1, highlighted: null },
  reducedMotion: false,
}
const AROUND: Surroundings = { layout: computeLayout({ width: 1280, height: 960 }), dpr: 2, headroom: 1 }

describe('createPictureMemory', () => {
  it('the first picture is new, the same one is not', () => {
    const memory = createPictureMemory()
    expect(memory.isNew(INPUT, AROUND)).toBe(true)
    memory.remember(INPUT, AROUND)
    expect(memory.isNew({ ...INPUT, time: 2, leds: { ...INPUT.leds }, controls: { ...INPUT.controls }, signal: { ...STEADY_SIGNAL } }, AROUND)).toBe(false)
  })

  it('flicker alone is not a change: it only shows while the picture is restless anyway', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    expect(memory.isNew({ ...INPUT, signal: { ...STEADY_SIGNAL, flicker: 1.01 } }, AROUND)).toBe(false)
  })

  it.each<[string, Partial<RenderInput>]>([
    ['text', { grid: createCellGrid(4, 2) }],
    ['the cursor', { cursor: { ...INPUT.cursor, col: 1 } }],
    ['a setting', { settings: { ...DEFAULT_SETTINGS, glow: 1 } }],
    ['the signal', { signal: { ...STEADY_SIGNAL, flash: 0.1 } }],
    ['a lamp', { leds: { power: 1, activity: 0.5, fault: 0 } }],
    ['a highlighted control', { controls: { pressedButton: -1, highlighted: 'speaker' } }],
    ['a held button', { controls: { pressedButton: 2, highlighted: null } }],
    ['reduced motion', { reducedMotion: true }],
  ])('notices %s', (_, patch) => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    expect(memory.isNew({ ...INPUT, ...patch }, AROUND)).toBe(true)
  })

  it('notices text that changed in place', () => {
    const memory = createPictureMemory()
    const grid = createCellGrid(4, 2)
    memory.remember({ ...INPUT, grid }, AROUND)
    grid.revision += 1
    expect(memory.isNew({ ...INPUT, grid }, AROUND)).toBe(true)
  })

  it('notices another size, display or headroom', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    expect(memory.isNew(INPUT, { ...AROUND, layout: computeLayout({ width: 1281, height: 960 }) })).toBe(true)
    expect(memory.isNew(INPUT, { ...AROUND, dpr: 1 })).toBe(true)
    expect(memory.isNew(INPUT, { ...AROUND, headroom: 1.5 })).toBe(true)
  })

  it('APP-07 forgets the picture with the device that held it', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    memory.forget()
    expect(memory.isNew(INPUT, AROUND)).toBe(true)
  })
})

describe('isRestless (NFR-03)', () => {
  it.each([
    ['full', 0.25, false, true],
    ['full', 0, false, true],
    ['full', 0, true, false],
    ['full', 0.25, true, true],
    ['subtle', 0.25, false, true],
    ['subtle', 0, false, false],
    ['off', 1, false, false],
  ] as const)('effects %s, interference %f, reduced motion %s: %s', (effects, interference, reducedMotion, expected) => {
    expect(isRestless({ ...DEFAULT_SETTINGS, effects, interference }, reducedMotion)).toBe(expected)
  })
})
