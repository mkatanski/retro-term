import { describe, expect, it, vi } from 'vitest'
import { createProgramClipboard } from './program-clipboard'

const encode = (text: string): string => Buffer.from(text).toString('base64')

function setUp() {
  const timers: (() => void)[] = []
  const clock = { time: 5 }
  const scene = { shown: 'one', enabled: true, broken: false }
  const written: string[] = []
  const onCopied = vi.fn<() => void>()
  const copy = createProgramClipboard<string>({
    clock: {
      now: () => clock.time,
      later: (run) => {
        timers.push(run)
        return () => undefined
      },
    },
    mayWrite: (channel) => scene.enabled && channel === scene.shown,
    write: (text) => {
      if (scene.broken) return Promise.reject(new Error('no clipboard'))
      written.push(text)
      return Promise.resolve()
    },
    onCopied,
  })
  const pass = (seconds: number): void => {
    clock.time += seconds
    for (const run of timers.splice(0)) run()
  }
  return { copy, scene, written, onCopied, pass }
}

describe('createProgramClipboard', () => {
  it('CLIP-01 writes what a program sends, and says so', async () => {
    const { copy, written, onCopied } = setUp()
    copy('one', encode('zażółć'))
    expect(written).toEqual(['zażółć'])
    await vi.waitFor(() => { expect(onCopied).toHaveBeenCalledOnce() })
  })

  it('CLIP-01 a channel in the background, or the setting turned off, changes nothing', async () => {
    const { copy, scene, written, onCopied } = setUp()
    copy('two', encode('no'))
    scene.enabled = false
    copy('one', encode('no'))
    await Promise.resolve()
    expect(written).toEqual([])
    expect(onCopied).not.toHaveBeenCalled()
  })

  it('CLIP-01, NFR-09 of a flood only the last one is written, ten times a second at most', () => {
    const { copy, written, pass } = setUp()
    for (let index = 0; index < 1000; index += 1) copy('one', encode(`text ${index}`))
    copy('two', encode('no'))
    expect(written).toEqual(['text 0'])
    pass(0.1)
    expect(written).toEqual(['text 0', 'text 999'])
  })

  it('CLIP-01 whoever waits is asked again before anything is written', () => {
    const { copy, scene, written, pass } = setUp()
    copy('one', encode('first'))
    copy('one', encode('second'))
    scene.shown = 'two'
    pass(0.1)
    expect(written).toEqual(['first'])
  })

  it('CLIP-01 what is no text, or a clipboard that cannot be used, is not announced', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { copy, scene, written, onCopied, pass } = setUp()
    copy('one', '!!!')
    pass(1)
    scene.broken = true
    copy('one', encode('text'))
    await vi.waitFor(() => { expect(warn).toHaveBeenCalledOnce() })
    expect(written).toEqual([])
    expect(onCopied).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
