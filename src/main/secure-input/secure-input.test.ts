import type { SecureInputState } from '@shared/ipc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RecordingSecureSwitch } from './recording-secure-switch'
import { SecureInput } from './secure-input'

const TERMINALS: Readonly<Record<string, string>> = { one: '/dev/ttys001', two: '/dev/ttys002' }

describe('SecureInput', () => {
  let reading: Set<string>
  let asked: string[]
  let automatic: boolean
  let keyboard: RecordingSecureSwitch
  let told: SecureInputState[]
  let secure: SecureInput

  const wait = (ms = 1000): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
  const switched = (): boolean[] => keyboard.calls.map(({ on }) => on)

  beforeEach(async () => {
    vi.useFakeTimers()
    reading = new Set()
    asked = []
    automatic = true
    keyboard = new RecordingSecureSwitch()
    told = []
    secure = new SecureInput({
      keyboard,
      ask: (terminal) => {
        asked.push(terminal)
        return Promise.resolve(reading.has(terminal))
      },
      terminalOf: (id) => TERMINALS[id] ?? null,
      automatic: () => automatic,
      onChange: (state) => { told.push(state) },
    })
    secure.setKeyboard(true)
    secure.show('one')
    await wait()
  })
  afterEach(() => { vi.useRealTimers() })

  /** A program of channel 1 reads a password now. */
  const startReading = async (): Promise<void> => {
    reading.add('/dev/ttys001')
    secure.touched('one')
    await wait()
  }

  it('SEC-01 is on while a password is read, and off after it', async () => {
    expect(switched()).toEqual([])
    await startReading()
    expect(keyboard.isOn).toBe(true)
    reading.clear()
    secure.touched('one')
    await wait()
    expect(switched()).toEqual([true, false])
    expect(told).toEqual([{ on: true, byHand: false }, { on: false, byHand: false }])
  })

  it('SEC-01 CHAN-10 the shell of a closed channel counts for nothing until it is shown again', async () => {
    await startReading()
    secure.gone('one')
    expect(keyboard.isOn).toBe(false)
    const before = asked.length
    secure.touched('one')
    await wait()
    expect(asked).toHaveLength(before)
    secure.show('one')
    await wait()
    expect(switched()).toEqual([true, false, true])
  })

  it('SEC-01 touches the switch only when something changes', async () => {
    await startReading()
    for (let key = 0; key < 20; key += 1) {
      secure.touched('one')
      await wait(100)
    }
    secure.setKeyboard(true)
    secure.show('one')
    secure.settingsChanged()
    expect(switched()).toEqual([true])
    expect(told).toHaveLength(1)
  })

  it.each([
    ['the window loses the keyboard', () => { secure.setKeyboard(false) }],
    ['another channel is shown', () => { secure.show('two') }],
    ['no channel with a shell is shown', () => { secure.show(null) }],
    ['the shell has ended', () => { secure.gone('one') }],
    ['the page is lost', () => { secure.letGo() }],
    ['the window is closed', () => { secure.dispose() }],
    ['it is turned off in the settings', () => {
      automatic = false
      secure.settingsChanged()
    }],
  ])('SEC-01 is off at once when %s, and stays off', async (_when, happen) => {
    await startReading()
    happen()
    expect(switched()).toEqual([true, false])
    await wait(5000)
    expect(switched()).toEqual([true, false])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SEC-01 looks again when the window has the keyboard back', async () => {
    await startReading()
    secure.setKeyboard(false)
    secure.setKeyboard(true)
    await wait()
    expect(switched()).toEqual([true, false, true])
    secure.setKeyboard(false)
    reading.clear()
    secure.setKeyboard(true)
    await wait()
    expect(switched()).toEqual([true, false, true, false])
  })

  it('SEC-05 asks only about the channel shown, and only while the window has the keyboard', async () => {
    asked.length = 0
    secure.touched('two')
    secure.gone('two')
    await wait()
    expect(asked).toEqual([])
    secure.setKeyboard(false)
    secure.touched('one')
    await wait()
    expect(asked).toEqual([])
    secure.setKeyboard(true)
    automatic = false
    secure.settingsChanged()
    secure.touched('one')
    await wait()
    expect(asked).toHaveLength(1)
  })

  describe('SEC-03 by hand', () => {
    it('stays on across channels until it is switched off', async () => {
      expect(secure.toggle()).toEqual({ on: true, byHand: true })
      secure.show('two')
      secure.gone('two')
      secure.show('one')
      await wait()
      expect(switched()).toEqual([true])
      expect(secure.toggle()).toEqual({ on: false, byHand: false })
      expect(switched()).toEqual([true, false])
    })

    it('counts only while the window has the keyboard', () => {
      secure.toggle()
      secure.setKeyboard(false)
      expect(secure.state).toEqual({ on: false, byHand: true })
      secure.setKeyboard(true)
      expect(secure.state).toEqual({ on: true, byHand: true })
      expect(switched()).toEqual([true, false, true])
    })

    it('works although passwords are not looked for', () => {
      automatic = false
      secure.settingsChanged()
      expect(secure.toggle()).toEqual({ on: true, byHand: true })
    })

    it('leaves no gap while a password is still being read', async () => {
      await startReading()
      expect(secure.toggle()).toEqual({ on: true, byHand: true })
      expect(secure.toggle()).toEqual({ on: true, byHand: false })
      expect(switched()).toEqual([true])
    })

    it.each([['the page is lost', () => { secure.letGo() }], ['the window is closed', () => { secure.dispose() }]])('ends when %s', (_when, happen) => {
      secure.toggle()
      happen()
      expect(secure.state).toEqual({ on: false, byHand: false })
      expect(keyboard.isOn).toBe(false)
    })
  })

  it('SEC-01 nothing turns it on after the window has closed', async () => {
    await startReading()
    secure.dispose()
    secure.setKeyboard(true)
    secure.show('one')
    secure.touched('one')
    expect(secure.toggle()).toEqual({ on: false, byHand: false })
    await wait()
    expect(switched()).toEqual([true, false])
  })
})
