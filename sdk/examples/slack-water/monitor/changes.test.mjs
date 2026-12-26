import { describe, expect, it } from 'vitest'
import { createMonitor } from '../testing/monitors.mjs'
import { createChanges } from './changes.mjs'

function open() {
  const monitor = createMonitor()
  return { ...createChanges(monitor.tell), take: monitor.take }
}
const dot = (id, x) => ({ type: 'dot', id, at: [x, 0] })

describe('SW-47 only what is new is sent', () => {
  it('names the fields that are different, and nothing when all are the same', () => {
    const { set, take } = open()
    set('keys.set', { 1: { legend: 'PORT' }, 5: { legend: 'HORN', light: 0 } })
    expect(take()).toEqual([['keys.set', { 1: { legend: 'PORT' }, 5: { legend: 'HORN', light: 0 } }]])
    set('keys.set', { 1: { legend: 'PORT' }, 5: { legend: 'HORN', light: 1 } })
    expect(take()).toEqual([['keys.set', { 5: { legend: 'HORN', light: 1 } }]])
    set('keys.set', { 1: { legend: 'PORT' }, 5: { legend: 'HORN', light: 1 } })
    set('lamps.set', { fault: 0 })
    set('lamps.set', { fault: 0 })
    expect(take()).toEqual([['lamps.set', { fault: 0 }]])
  })

  it('shows a scene once, then changes the elements that are different, and takes it away', () => {
    const { scene, take } = open()
    const area = { col: 0, row: 1, cols: 9, rows: 9 }
    scene('radar', undefined)
    expect(take()).toEqual([])
    scene('radar', { area, elements: [dot('a', 1), dot('b', 1)] })
    expect(take()).toEqual([['scene.show', { id: 'radar', area, elements: [dot('a', 1), dot('b', 1)] }]])
    scene('radar', { area: { ...area }, elements: [dot('a', 1), dot('b', 1)] })
    expect(take()).toEqual([])
    scene('radar', { area, elements: [dot('a', 1), dot('b', 2), dot('c', 1)] })
    expect(take()).toEqual([['scene.update', { id: 'radar', set: [dot('b', 2), dot('c', 1)], remove: [] }]])
    scene('radar', { area, elements: [dot('b', 2)] })
    expect(take()).toEqual([['scene.update', { id: 'radar', set: [], remove: ['a', 'c'] }]])
    scene('radar', undefined)
    scene('radar', undefined)
    expect(take()).toEqual([['scene.remove', { id: 'radar' }]])
    scene('radar', { area, elements: [dot('b', 2)] })
    expect(take()).toEqual([['scene.show', { id: 'radar', area, elements: [dot('b', 2)] }]])
  })

  it('shows a scene anew when it has another place', () => {
    const { scene, take } = open()
    scene('radar', { area: { col: 0, row: 1, cols: 9, rows: 9 }, elements: [dot('a', 1)] })
    take()
    const moved = { area: { col: 0, row: 2, cols: 9, rows: 9 }, elements: [dot('a', 1)] }
    scene('radar', moved)
    expect(take()).toEqual([['scene.show', { id: 'radar', ...moved }]])
  })
})
