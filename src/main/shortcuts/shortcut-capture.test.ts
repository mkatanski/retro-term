import { beforeEach, describe, expect, it } from 'vitest'
import { ShortcutCapture } from './shortcut-capture'

describe('KEYS-09 ShortcutCapture', () => {
  let focused: boolean
  let log: boolean[]
  let capture: ShortcutCapture
  beforeEach(() => {
    focused = true
    log = []
    capture = new ShortcutCapture({ mayStart: () => focused, apply: (on) => log.push(on) })
  })

  it('switches everything off for as long as the page records', () => {
    capture.set(true)
    capture.set(true)
    expect(capture.isOn).toBe(true)
    capture.set(false)
    capture.set(false)
    expect(log).toEqual([true, false])
  })

  it('ends by itself when the page or the user is gone', () => {
    capture.end()
    expect(log).toEqual([])
    capture.set(true)
    capture.end()
    capture.end()
    expect(capture.isOn).toBe(false)
    expect(log).toEqual([true, false])
  })

  it('does not start behind the back of a user who is in another app', () => {
    focused = false
    capture.set(true)
    expect(log).toEqual([])
  })
})
