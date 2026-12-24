import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import { createSettingsStore } from './settings-store'

/** Main as seen from the renderer: answers in the order it was asked, whenever the test lets it. */
function setup() {
  let stored = DEFAULT_SETTINGS
  const answers: (() => void)[] = []
  const onChange = vi.fn<(next: Settings, previous: Settings) => void>()
  const store = createSettingsStore({
    initial: DEFAULT_SETTINGS,
    save: (patch) => {
      stored = { ...stored, ...patch }
      const answer = stored
      return new Promise((resolve) => answers.push(() => { resolve(answer) }))
    },
    onChange,
  })
  const answer = async (): Promise<void> => {
    answers.shift()?.()
    await Promise.resolve()
    await Promise.resolve()
  }
  return { store, onChange, answer }
}

describe('createSettingsStore', () => {
  it('applies a change at once and reports what changed', () => {
    const { store, onChange } = setup()
    store.set({ brightness: 0.7 })
    expect(store.current.brightness).toBe(0.7)
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...DEFAULT_SETTINGS, brightness: 0.7 }, DEFAULT_SETTINGS)
  })

  it('does not report a change to the same value, or the answer of main to its own change', async () => {
    const { store, onChange, answer } = setup()
    store.set({ brightness: DEFAULT_SETTINGS.brightness })
    store.set({ glow: 1 })
    await answer()
    await answer()
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('CTRL-01 late answers do not turn a knob back while it is being dragged', async () => {
    const { store, answer } = setup()
    store.set({ brightness: 0.7 })
    store.set({ brightness: 0.8 })
    store.receive({ ...DEFAULT_SETTINGS, brightness: 0.7 })
    await answer()
    expect(store.current.brightness).toBe(0.8)
    await answer()
    expect(store.current.brightness).toBe(0.8)
  })

  it('takes over a change made in main', () => {
    const { store, onChange } = setup()
    store.receive({ ...DEFAULT_SETTINGS, sound: true })
    expect(store.current.sound).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('never holds an impossible value', () => {
    const { store } = setup()
    store.set({ brightness: 7, fontSize: 13 })
    expect(store.current).toMatchObject({ brightness: 1, fontSize: DEFAULT_SETTINGS.fontSize })
  })

  it('keeps the change when it cannot be saved', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined)
    const store = createSettingsStore({ initial: DEFAULT_SETTINGS, save: () => Promise.reject(new Error('disk full')), onChange: () => undefined })
    store.set({ sound: true })
    await vi.waitFor(() => { expect(warn).toHaveBeenCalled() })
    expect(store.current.sound).toBe(true)
    warn.mockRestore()
  })
})
