import { beforeEach, describe, expect, it } from 'vitest'
import { DockProgressBar } from './dock-progress'
import { RecordingDock } from './recording-dock'

describe('DockProgressBar TERM-15', () => {
  let dock: RecordingDock
  let bar: DockProgressBar
  beforeEach(() => {
    dock = new RecordingDock()
    bar = new DockProgressBar(dock, { inFront: false, enabled: true })
  })

  it('shows progress while another app is in front, and takes it away at the end', () => {
    bar.set(30)
    bar.set('unknown')
    bar.set(null)
    expect(dock.calls).toEqual(['progress 30', 'progress unknown', 'progress'])
  })

  it('asks the Dock for nothing that it shows already', () => {
    bar.set(null)
    bar.set(30)
    bar.set(30)
    expect(dock.calls).toEqual(['progress 30'])
  })

  it('shows nothing while the app is in front, and what is true by then once it is left', () => {
    bar.setInFront(true)
    bar.set(30)
    expect(dock.calls).toEqual([])
    bar.set(40)
    bar.setInFront(false)
    expect(dock.calls).toEqual(['progress 40'])
    bar.setInFront(true)
    expect(dock.calls).toEqual(['progress 40', 'progress'])
  })

  it('follows the setting', () => {
    bar.set(30)
    bar.setEnabled(false)
    bar.set(50)
    expect(dock.calls).toEqual(['progress 30', 'progress'])
    bar.setEnabled(true)
    expect(dock.calls.at(-1)).toBe('progress 50')
  })

  it('comes back with the icon', () => {
    bar.refresh()
    expect(dock.calls).toEqual([])
    bar.set(30)
    bar.refresh()
    expect(dock.calls).toEqual(['progress 30', 'progress 30'])
  })
})
