import { beforeEach, describe, expect, it } from 'vitest'
import { CallBadge } from './call-badge'
import { RecordingDock } from './recording-dock'

describe('CallBadge', () => {
  let dock: RecordingDock
  let badge: CallBadge
  beforeEach(() => {
    dock = new RecordingDock()
    badge = new CallBadge(dock, { inFront: false, enabled: true })
  })

  it('CALL-05 bounces once and shows the number while another app is in front', () => {
    badge.setCalls(1)
    expect(dock.calls).toEqual(['badge 1', 'bounce'])
    badge.setCalls(1)
    expect(dock.calls).toEqual(['badge 1', 'bounce'])
  })

  it('CALL-05 the number follows the calls, and only a new one bounces', () => {
    badge.setCalls(1)
    badge.setCalls(3)
    badge.setCalls(2)
    expect(dock.calls).toEqual(['badge 1', 'bounce', 'badge 3', 'bounce', 'badge 2'])
    badge.setCalls(0)
    expect(dock.calls.slice(5)).toEqual(['badge', 'cancel bounce'])
  })

  it('CALL-05 stays quiet while the app is in front, and shows what is left when the user goes', () => {
    badge.setInFront(true)
    badge.setCalls(2)
    expect(dock.calls).toEqual([])
    badge.setInFront(false)
    expect(dock.calls).toEqual(['badge 2'])
    badge.setInFront(true)
    expect(dock.calls).toEqual(['badge 2', 'badge'])
  })

  it('CALL-05 can be turned off and on', () => {
    badge.setCalls(1)
    badge.setEnabled(false)
    badge.setCalls(2)
    expect(dock.calls).toEqual(['badge 1', 'bounce', 'badge', 'cancel bounce'])
    badge.setEnabled(true)
    expect(dock.calls.slice(4)).toEqual(['badge 2'])
  })

  it('writes the number again when the icon has been away', () => {
    badge.refresh()
    expect(dock.calls).toEqual([])
    badge.setCalls(1)
    badge.refresh()
    expect(dock.calls).toEqual(['badge 1', 'bounce', 'badge 1'])
  })
})
