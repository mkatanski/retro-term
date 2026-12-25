import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COME_BACK_MS, DockPresence } from './dock-presence'

describe('DROP-01 DockPresence', () => {
  let log: string[]
  let presence: DockPresence
  beforeEach(() => {
    vi.useFakeTimers()
    log = []
    presence = new DockPresence({ leave: () => log.push('leave'), comeBack: () => log.push('come back') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('leaves at once and comes back a little later', () => {
    presence.leave()
    presence.comeBackSoon()
    vi.advanceTimersByTime(COME_BACK_MS - 1)
    expect(log).toEqual(['leave'])
    vi.advanceTimersByTime(1)
    expect(log).toEqual(['leave', 'come back'])
  })

  it('stays away when the monitor is wanted again before that', () => {
    for (let i = 0; i < 5; i++) {
      presence.leave()
      presence.comeBackSoon()
      vi.advanceTimersByTime(COME_BACK_MS / 2)
    }
    expect(log).toEqual(['leave'])
    presence.leave()
    vi.advanceTimersByTime(10 * COME_BACK_MS)
    expect(log).toEqual(['leave'])
  })

  it('comes back at once for the ordinary window, and only once', () => {
    presence.leave()
    presence.comeBackSoon()
    presence.comeBackNow()
    presence.comeBackNow()
    vi.advanceTimersByTime(COME_BACK_MS)
    expect(log).toEqual(['leave', 'come back'])
  })

  it('does nothing while the icon is where it belongs', () => {
    presence.comeBackSoon()
    presence.comeBackNow()
    vi.advanceTimersByTime(COME_BACK_MS)
    expect(log).toEqual([])
  })
})
