import type { SecureInputState } from '@shared/ipc'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSecureInput, type SecureInput } from './secure-input'

describe('createSecureInput', () => {
  let shown: { id: string | null }
  let sent: (string | null)[]
  let notices: string[]
  let said: string[]
  let answer: SecureInputState | Error
  let tell: (state: SecureInputState) => void
  let secure: SecureInput

  beforeEach(() => {
    shown = { id: null }
    sent = []
    notices = []
    said = []
    secure = createSecureInput({
      bridge: {
        show: (id) => { sent.push(id) },
        toggle: () => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)),
        onChange: (listener) => {
          tell = listener
          return () => undefined
        },
      },
      bank: { get shown() { return shown } },
      notice: (text) => { notices.push(text) },
      say: (text) => { said.push(text) },
      onChange: () => undefined,
    })
  })

  it('SEC-01 tells main which shell is on the tube, once', () => {
    secure.look()
    expect(sent).toEqual([])
    shown = { id: 'one' }
    secure.look()
    secure.look()
    shown = { id: 'two' }
    secure.look()
    shown = { id: null }
    secure.look()
    expect(sent).toEqual(['one', 'two', null])
  })

  it('SEC-02 knows and says that it is on, whoever has switched it on', () => {
    expect(secure.isOn).toBe(false)
    tell({ on: true, byHand: false })
    expect([secure.isOn, secure.isByHand]).toEqual([true, false])
    tell({ on: false, byHand: true })
    expect([secure.isOn, secure.isByHand]).toEqual([false, true])
    expect(said).toEqual(['Secure keyboard entry is on', ''])
  })

  it.each<[SecureInputState, string]>([
    [{ on: true, byHand: true }, 'SECURE INPUT ON'],
    [{ on: false, byHand: true }, 'SECURE INPUT ON'],
    [{ on: false, byHand: false }, 'SECURE INPUT OFF'],
    [{ on: true, byHand: false }, 'SECURE INPUT FOR PASSWORD ONLY'],
  ])('SEC-03 the monitor says what the command has done: %o', async (state, notice) => {
    answer = state
    secure.toggle()
    await vi.waitFor(() => { expect(notices).toEqual([notice]) })
  })

  it('SEC-03 promises nothing when main does not answer', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined)
    answer = new Error('gone')
    secure.toggle()
    await vi.waitFor(() => { expect(warn).toHaveBeenCalledOnce() })
    expect(notices).toEqual([])
    warn.mockRestore()
  })
})
