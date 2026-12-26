import { describe, expect, it } from 'vitest'
import { createMonitor, named } from '../testing/monitors.mjs'
import { quiet, ship, viewOf } from '../testing/worlds.mjs'
import { createLighthouse } from './lighthouse.mjs'

const PLACE = { pause: { col: 36, row: 11, cols: 8, rows: 1 } }

function open(state) {
  const monitor = createMonitor(state)
  const show = createLighthouse(monitor)
  const scenes = named(monitor.take(), 'scene.show')
  const at = (cover, places = cover === 'pause' ? PLACE : {}) => show(viewOf(quiet([ship('K')]), { cover }), places)
  return { monitor, scenes, at, asked: () => named(monitor.take(), 'idle.set').map(({ on }) => on) }
}

describe('SW-43 a lighthouse while the game is paused', () => {
  it('is in the place of the idle screen from the beginning, with a light that turns by itself', () => {
    const { scenes: [scene, ...others] } = open()
    expect(others).toEqual([])
    expect(scene).toMatchObject({ id: 'lighthouse', place: 'idle' })
    expect(scene.elements.some(({ spin = 0 }) => spin !== 0)).toBe(true)
    expect(scene.elements.some(({ text }) => text === 'PAUSED')).toBe(true)
  })

  it('comes with a pause and goes with it, and is asked for once', () => {
    const { at, asked } = open()
    at('help')
    at(null)
    expect(asked()).toEqual([])
    at('pause')
    at('pause')
    expect(asked()).toEqual([true])
    at(null)
    at(null)
    expect(asked()).toEqual([false])
    at('report')
    at('help')
    expect(asked()).toEqual([])
  })

  it('does not hide what a window that is too small has to say, nor comes when it has grown', () => {
    const { at, asked } = open()
    at(null)
    at('pause', {})
    at('pause')
    expect(asked()).toEqual([])
    at(null)
    at('pause')
    expect(asked().at(-1)).toBe(true)
  })

  it('SW-45 is not asked for while another channel is on the tube, nor when the player is back', () => {
    const { monitor, at, asked } = open()
    at(null)
    monitor.emit('shown', { shown: false })
    at('pause')
    monitor.emit('shown', { shown: true })
    at('pause')
    expect(asked()).toEqual([])
  })
})
