import { describe, expect, it } from 'vitest'
import { closedNotice } from './closed-notice'

describe('closedNotice', () => {
  it('CHAN-09 says which channel is shown, and how the closed one comes back', () => {
    expect(closedNotice(1, 2, {})).toBe('CHANNEL 1 - CMD+SHIFT+T REOPENS 2')
  })

  it('CHAN-09 names the shortcut of the user, and none where there is none', () => {
    expect(closedNotice(3, 8, { 'channel-undo-close': 'Ctrl+Alt+Z' })).toBe('CHANNEL 3 - CTRL+ALT+Z REOPENS 8')
    expect(closedNotice(1, 2, { 'channel-undo-close': null })).toBe('CHANNEL 1 - CHANNEL 2 CAN COME BACK')
    // Another command has taken it.
    expect(closedNotice(1, 2, { copy: 'Cmd+Shift+T' })).toBe('CHANNEL 1 - CHANNEL 2 CAN COME BACK')
  })
})
