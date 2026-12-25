import { describe, expect, it, vi } from 'vitest'
import { createLiveLayout, US_LAYOUT } from './keyboard-layout'

describe('KBD-01 the keyboard layout', () => {
  it('knows a US keyboard by heart', () => {
    expect(['KeyQ', 'Digit7', 'Slash', 'Space', 'F5', 'Numpad1'].map(US_LAYOUT)).toEqual(['q', '7', '/', ' ', undefined, undefined])
  })

  it('asks the browser for the real one, and again when told to', async () => {
    let letter = 'a'
    const { layout, refresh } = createLiveLayout({ keyboard: { getLayoutMap: () => Promise.resolve(new Map([['KeyQ', letter]])) } })
    expect(layout('KeyQ')).toBe('q')
    await vi.waitFor(() => { expect(layout('KeyQ')).toBe('a') })
    expect(layout('KeyW')).toBe('w')
    letter = 'й'
    refresh()
    await vi.waitFor(() => { expect(layout('KeyQ')).toBe('й') })
  })

  it('makes do without', () => {
    expect(createLiveLayout({}).layout('KeyQ')).toBe('q')
  })
})
