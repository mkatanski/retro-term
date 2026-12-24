import { describe, expect, it, vi } from 'vitest'
import { createBootScreen } from './boot-screen'

const INFO = { version: '1.0.0', shell: 'zsh', cols: 60, rows: 14, gpu: '960 LINES' }

function setup() {
  const onParsed = vi.fn<() => void>()
  const boot = createBootScreen(INFO, { now: () => 0, mayFlash: () => true, onParsed })
  const text = (): string => {
    boot.session.sync()
    return boot.session.grid.chars.map((char) => (char === '' ? ' ' : char)).join('')
  }
  return { boot, text, onParsed }
}

describe('createBootScreen', () => {
  it('FX-01 types the log out on a screen of its own as time passes', async () => {
    const { boot, text } = setup()
    boot.advance(0)
    boot.advance(0.3)
    await vi.waitFor(() => { expect(text()).toContain('SELF TEST') })
    expect(text()).not.toContain('STANDING BY')
    boot.advance(boot.duration)
    await vi.waitFor(() => { expect(text()).toContain('STANDING BY') })
  })

  it('writes each part once, however often it is asked', async () => {
    const { boot, text, onParsed } = setup()
    for (let step = 0; step <= 200; step += 1) boot.advance((step / 200) * boot.duration)
    await vi.waitFor(() => { expect(text()).toContain('STANDING BY') })
    expect(text().match(/SELF TEST/g)).toHaveLength(1)
    expect(onParsed.mock.calls.length).toBeLessThan(20)
  })
})
