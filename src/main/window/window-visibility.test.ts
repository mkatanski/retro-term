import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { watchVisibility } from './window-visibility'

function setup(initially: boolean) {
  const window = new EventEmitter()
  const seen: boolean[] = []
  watchVisibility(window, initially, (visible) => seen.push(visible))
  return { window, seen }
}

describe('NFR-03 watchVisibility', () => {
  it('tells how it is, then every change', () => {
    const { window, seen } = setup(false)
    window.emit('show')
    window.emit('hide')
    window.emit('show')
    window.emit('minimize')
    window.emit('restore')
    expect(seen).toEqual([false, true, false, true, false, true])
  })

  it('does not repeat itself', () => {
    const { window, seen } = setup(true)
    window.emit('show')
    window.emit('minimize')
    window.emit('hide')
    window.emit('restore')
    window.emit('show')
    expect(seen).toEqual([true, false, true])
  })

  it('ends with the window', () => {
    const { window, seen } = setup(true)
    window.emit('closed')
    expect(seen).toEqual([true, false])
  })
})
