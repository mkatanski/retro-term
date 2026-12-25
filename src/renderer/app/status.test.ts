import { describe, expect, it, vi } from 'vitest'
import type { MessagePanel } from './message'
import { createStatus } from './status'

function setup() {
  const states: string[] = []
  let shown: MessagePanel | string | null = null
  const actions = { retry: vi.fn<() => void>(), quit: vi.fn<() => void>() }
  const status = createStatus({
    setPageState: (state) => { states.push(state) },
    message: {
      show: (panel) => { shown = panel },
      announce: (text) => { shown = text },
      clear: () => { shown = null },
    },
    ...actions,
  })
  return { status, actions, state: () => states.at(-1), shown: () => shown }
}

const isPanel = (shown: MessagePanel | string | null): shown is MessagePanel => typeof shown === 'object' && shown !== null

describe('createStatus', () => {
  it('shows the state of the app on the page', () => {
    const { status, state, shown } = setup()
    status.setState('running')
    expect(state()).toBe('running')
    expect(shown()).toBeNull()
  })

  it('APP-07 a missing GPU covers every state but the last, and says so with a way out', () => {
    const { status, state, shown, actions } = setup()
    status.setGpuError('No GPU adapter found')
    status.setState('running')
    expect(state()).toBe('gpu-error')
    const panel = shown()
    if (!isPanel(panel)) throw new Error('no panel')
    expect(panel.text).toContain('GPU')
    expect(panel.text).toContain('Your shell is still running.')
    expect(panel.actions.map(({ label }) => label)).toEqual(['Retry', 'Quit'])
    panel.actions.forEach(({ run }) => { run() })
    expect(actions.retry).toHaveBeenCalledTimes(1)
    expect(actions.quit).toHaveBeenCalledTimes(1)
    status.setState('powering-off')
    expect(state()).toBe('powering-off')
  })

  it('APP-07 is back to normal once there is a picture again', () => {
    const { status, state, shown } = setup()
    status.setState('running')
    status.setGpuError('gone')
    status.setGpuError(null)
    expect(state()).toBe('running')
    expect(shown()).toBeNull()
  })

  it('SHELL-06 announces a failed shell, which the CRT shows, and puts it on the panel when there is no CRT', () => {
    const { status, shown } = setup()
    status.setShellNotice('zsh exited with code 1.')
    expect(shown()).toBe('zsh exited with code 1.')
    status.setGpuError('gone')
    const panel = shown()
    expect(isPanel(panel) && panel.text).toContain('zsh exited with code 1.')
    status.setGpuError(null)
    status.setShellNotice(null)
    expect(shown()).toBeNull()
  })
})
