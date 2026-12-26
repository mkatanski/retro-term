import { describe, expect, it, vi } from 'vitest'
import { createLiveLayout, latinKey, US_LAYOUT } from './keyboard-layout'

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

describe('SEL-02 letters as keys', () => {
  const key = (typed: string, code: string, init: { readonly shiftKey?: boolean; readonly altKey?: boolean } = {}): string => latinKey({ key: typed, code, shiftKey: false, altKey: false, ...init })

  it('are as typed, and by their place where there are no Latin ones', () => {
    expect([key('y', 'KeyZ'), key('Y', 'KeyZ', { shiftKey: true }), key('$', 'Digit4', { shiftKey: true })]).toEqual(['y', 'Y', '$'])
    expect([key('н', 'KeyY'), key('Н', 'KeyY', { shiftKey: true })]).toEqual(['y', 'Y'])
    expect([key('ł', 'KeyL', { altKey: true }), key('Escape', 'Escape')]).toEqual(['ł', 'Escape'])
  })
})
