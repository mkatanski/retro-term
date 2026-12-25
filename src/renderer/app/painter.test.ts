import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createCellGrid } from '../contracts/cell-grid'
import { PLAIN_SCENE, UNTOUCHED, type RenderInput } from '../contracts/render'
import { STEADY_SIGNAL } from '../contracts/signal'
import type { Renderer } from '../gpu/renderer'
import { createPainter, type PainterScene } from './painter'
import { nextView } from './view'

const INPUT: RenderInput = {
  time: 1,
  grid: createCellGrid(4, 2),
  cursor: { col: 0, row: 0, visible: true, style: 'block', blink: false, focused: true, movedAt: 0 },
  settings: { ...DEFAULT_SETTINGS, effects: 'off' },
  signal: STEADY_SIGNAL,
  leds: { power: 1, activity: 0, fault: 0, call: 0 },
  controls: UNTOUCHED,
  reducedMotion: false,
  ...PLAIN_SCENE,
}
const SCENE: PainterScene = { input: INPUT, view: nextView(null, { width: 1280, height: 960 }, 2, 25), headroom: 1, animating: false, calm: false }

function createRenderer(): { renderer: Renderer; calls: string[] } {
  const calls: string[] = []
  const renderer: Renderer = {
    gpu: 'test',
    setView: () => { calls.push('view') },
    setHeadroom: (headroom) => { calls.push(`headroom ${headroom}`) },
    draw: () => { calls.push('draw') },
    ageBurnIn: () => undefined,
    lost: new Promise(() => undefined),
    loseDevice: () => undefined,
    dispose: () => undefined,
  }
  return { renderer, calls }
}

describe('createPainter', () => {
  it('sizes the canvas and draws in one go', () => {
    const { renderer, calls } = createRenderer()
    const painter = createPainter(() => renderer)
    expect(painter.paint(SCENE)).toEqual({ drawn: true, next: Number.POSITIVE_INFINITY })
    expect(calls).toEqual(['view', 'headroom 1', 'draw'])
    expect(painter.frames).toBe(1)
  })

  it('NFR-03 leaves a finished picture alone', () => {
    const { renderer } = createRenderer()
    const painter = createPainter(() => renderer)
    painter.paint(SCENE)
    expect(painter.paint({ ...SCENE, input: { ...INPUT, time: 2 } }).drawn).toBe(false)
    expect(painter.frames).toBe(1)
  })

  it.each([
    ['ages with one frame every 5 s', { burnIn: 0.35, effects: 'subtle' }, 4],
    ['stands still without burn-in', { burnIn: 0, effects: 'subtle' }, 0],
    ['stands still without effects', { burnIn: 0.35, effects: 'off' }, 0],
  ] as const)('TUBE-02 NFR-03 a picture that nothing moves %s', (_, patch, expected) => {
    const { renderer } = createRenderer()
    const painter = createPainter(() => renderer)
    const settings = { ...DEFAULT_SETTINGS, interference: 0, ...patch }
    const paint = (time: number): number => painter.paint({ ...SCENE, input: { ...INPUT, time, settings, reducedMotion: true } }).next
    for (let time = 0; time < 6; time += 1 / 60) paint(time)
    const before = painter.frames
    for (let time = 6; time < 26; time = Math.max(time + 1 / 60, Math.min(26, paint(time)))) paint(time)
    expect(painter.frames - before).toBe(expected)
  })

  it('TUBE-02 draws once more when the tube itself has aged', () => {
    const { renderer } = createRenderer()
    const painter = createPainter(() => renderer)
    painter.paint(SCENE)
    painter.repaint()
    expect(painter.paint({ ...SCENE, input: { ...INPUT, time: 2 } }).drawn).toBe(true)
  })

  it('APP-07 draws the same content again on a new device, and counts on', () => {
    let { renderer } = createRenderer()
    const painter = createPainter(() => renderer)
    painter.paint(SCENE)
    renderer = createRenderer().renderer
    expect(painter.paint(SCENE).drawn).toBe(true)
    expect(painter.frames).toBe(2)
  })

  it('APP-07 without a device draws nothing, but keeps the lamps of the page going', () => {
    const painter = createPainter(() => null)
    expect(painter.paint(SCENE)).toEqual({ drawn: false, next: Number.POSITIVE_INFINITY })
    const { drawn, next } = painter.paint({ ...SCENE, animating: true })
    expect(drawn).toBe(false)
    expect(next).toBeGreaterThan(1)
    expect(next).toBeLessThan(1.1)
  })
})
