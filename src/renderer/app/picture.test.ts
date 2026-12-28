import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import { createCellGrid } from '../contracts/cell-grid'
import type { ScreenImage } from '../contracts/pictures'
import { PLAIN_SCENE, UNTOUCHED, type RenderInput } from '../contracts/render'
import { ONE_CHANNEL, STEADY_SIGNAL } from '../contracts/signal'
import { createPictureMemory, isRestless, type Surroundings } from './picture'

const INPUT: RenderInput = {
  time: 1,
  grid: createCellGrid(4, 2),
  cursor: { col: 0, row: 0, visible: true, style: 'block', blink: true, focused: true, movedAt: 0 },
  settings: DEFAULT_SETTINGS,
  signal: STEADY_SIGNAL,
  leds: { power: 1, activity: 0, fault: 0, call: 0 },
  controls: UNTOUCHED,
  reducedMotion: false,
  ...PLAIN_SCENE,
}
const IMAGE: ScreenImage = { id: 1, source: {} as ImageBitmap, x: 0, y: 0, width: 10, height: 10, revealed: 0.5 }
const AROUND: Surroundings = { layout: computeLayout({ width: 1280, height: 960 }), dpr: 2, headroom: 1 }

describe('createPictureMemory', () => {
  it('the first picture is new, the same one is not', () => {
    const memory = createPictureMemory()
    expect(memory.compare(INPUT, AROUND)).toBe('new')
    memory.remember(INPUT, AROUND)
    expect(memory.compare({ ...INPUT, time: 2, leds: { ...INPUT.leds }, controls: { ...INPUT.controls }, signal: { ...STEADY_SIGNAL } }, AROUND)).toBe('none')
  })

  it('NFR-03 tells a change of the load from all others', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    const loaded = { ...INPUT, signal: { ...STEADY_SIGNAL, load: 0.5 } }
    expect(memory.compare(loaded, AROUND)).toBe('nudged')
    expect(memory.compare({ ...loaded, place: { x: 1, y: 0 } }, AROUND)).toBe('new')
    memory.remember(loaded, AROUND)
    expect(memory.compare(loaded, AROUND)).toBe('none')
  })

  it('flicker alone is not a change: it only shows while the picture is restless anyway', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    expect(memory.compare({ ...INPUT, signal: { ...STEADY_SIGNAL, flicker: 1.01 } }, AROUND)).toBe('none')
  })

  it.each<[string, Partial<RenderInput>]>([
    ['text', { grid: createCellGrid(4, 2) }],
    ['the cursor', { cursor: { ...INPUT.cursor, col: 1 } }],
    ['a setting', { settings: { ...DEFAULT_SETTINGS, glow: 1 } }],
    ['the signal', { signal: { ...STEADY_SIGNAL, flash: 0.1 } }],
    ['a lamp', { leds: { power: 1, activity: 0.5, fault: 0, call: 0 } }],
    ['a highlighted control', { controls: { ...UNTOUCHED, highlighted: 'speaker' } }],
    ['a held button', { controls: { ...UNTOUCHED, pressedKey: 2 } }],
    ['the lamp of a key', { keys: [{ name: 'Find', legend: 'FIND', light: 1, on: null }] }],
    ['the name plate', { controls: { ...UNTOUCHED, plateIn: true } }],
    ['reduced motion', { reducedMotion: true }],
    ['a call', { leds: { ...INPUT.leds, call: 1 } }],
    ['degaussing', { signal: { ...STEADY_SIGNAL, degauss: 0.5 } }],
    ['another channel', { channels: { ...ONE_CHANNEL, active: 2 } }],
    ['a channel lamp', { channels: { ...ONE_CHANNEL, lamps: [1, 0.35, 0, 0, 0, 0, 0, 0] } }],
    ['a drawing', { vectors: { strokes: new Float32Array(8), count: 1, revision: 1 } }],
    ['an image', { images: [IMAGE] }],
    ['a moved window', { place: { x: 0.5, y: 0 } }],
  ])('notices %s', (_, patch) => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    expect(memory.compare({ ...INPUT, ...patch }, AROUND)).toBe('new')
  })

  it('notices an image that grows, moves or goes', () => {
    const memory = createPictureMemory()
    memory.remember({ ...INPUT, images: [IMAGE] }, AROUND)
    expect(memory.compare({ ...INPUT, images: [{ ...IMAGE }] }, AROUND)).toBe('none')
    for (const images of [[], [{ ...IMAGE, revealed: 0.6 }], [{ ...IMAGE, y: 3 }], [{ ...IMAGE, part: { x: 0, y: 0.5, width: 1, height: 0.5 } }], [IMAGE, IMAGE]]) {
      expect(memory.compare({ ...INPUT, images }, AROUND)).toBe('new')
    }
  })

  it('REMOTE-42 notices when what stands in front of the images lets more light through', () => {
    const memory = createPictureMemory()
    const plate = { x: 0, y: 0, width: 10, height: 10 }
    const veiled = { ...INPUT, images: [IMAGE], plates: [{ ...plate, light: 0.05 }] }
    memory.remember(veiled, AROUND)
    expect(memory.compare({ ...veiled, plates: [{ ...plate, light: 0.05 }] }, AROUND)).toBe('none')
    expect(memory.compare({ ...veiled, plates: [plate] }, AROUND)).toBe('new')
  })

  it('notices text that changed in place', () => {
    const memory = createPictureMemory()
    const grid = createCellGrid(4, 2)
    memory.remember({ ...INPUT, grid }, AROUND)
    grid.revision += 1
    expect(memory.compare({ ...INPUT, grid }, AROUND)).toBe('new')
  })

  it('notices another size, display or headroom', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    expect(memory.compare(INPUT, { ...AROUND, layout: computeLayout({ width: 1281, height: 960 }) })).toBe('new')
    expect(memory.compare(INPUT, { ...AROUND, dpr: 1 })).toBe('new')
    expect(memory.compare(INPUT, { ...AROUND, headroom: 1.5 })).toBe('new')
  })

  it('APP-07 forgets the picture with the device that held it', () => {
    const memory = createPictureMemory()
    memory.remember(INPUT, AROUND)
    memory.forget()
    expect(memory.compare(INPUT, AROUND)).toBe('new')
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
