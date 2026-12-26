import type { PtyDataEvent, PtyExitEvent, PtySession, RetroTermBridge } from '@shared/ipc'
import { describe, expect, it, vi } from 'vitest'
import { TerminalSession } from '../terminal'
import { createShellLink } from './shell-link'

const SHELL: PtySession = { id: 'one', pid: 1, shell: 'zsh', integrated: true, host: 'mac.local' }

function setup() {
  const calls: unknown[][] = []
  let data: (event: PtyDataEvent) => void = () => undefined
  let exit: (event: PtyExitEvent) => void = () => undefined
  let settle: { resolve: (session: PtySession) => void; reject: (error: Error) => void } | null = null
  const pty: RetroTermBridge['pty'] = {
    spawn: (size) => {
      calls.push(['spawn', size.cols, size.rows])
      return new Promise((resolve, reject) => { settle = { resolve, reject } })
    },
    write: (...args) => { calls.push(['write', ...args]) },
    resize: (...args) => { calls.push(['resize', ...args]) },
    ack: (...args) => { calls.push(['ack', ...args]) },
    kill: (...args) => { calls.push(['kill', ...args]) },
    job: () => Promise.resolve(null),
    rest: () => undefined,
    onData: (listener) => { data = listener; return () => { data = () => undefined } },
    onExit: (listener) => { exit = listener; return () => { exit = () => undefined } },
  }
  const session = new TerminalSession({ cols: 20, rows: 4, now: () => 0, mayFlash: () => true })
  const text = (): string => {
    session.sync()
    return session.grid.chars.join('')
  }
  const events = { onOutput: vi.fn<(chars: number) => void>(), onParsed: vi.fn<() => void>(), onExit: vi.fn<(exitCode: number) => void>() }
  const link = createShellLink({ pty, session, ...events })
  return {
    link, calls, session, text, events,
    data: (chunk: string, id = 'one') => { data({ id, data: chunk }) },
    exit: (exitCode: number) => { exit({ id: 'one', exitCode }) },
    spawned: async (started: Promise<unknown>) => { settle?.resolve(SHELL); await started },
    failed: (error: Error) => { settle?.reject(error) },
  }
}

describe('createShellLink', () => {
  it('starts a shell of the right size and tells who it is', async () => {
    const { link, calls, spawned } = setup()
    const started = link.start({ cols: 20, rows: 4 })
    await spawned(started)
    expect(await started).toEqual(SHELL)
    expect(calls).toEqual([['spawn', 20, 4]])
  })

  it('SHELL-07 acknowledges output once it is parsed, whether or not anything is drawn', async () => {
    const { link, calls, data, spawned, events, text } = setup()
    await spawned(link.start({ cols: 20, rows: 4 }))
    data('hello')
    expect(events.onOutput).toHaveBeenCalledExactlyOnceWith(5)
    expect(calls).not.toContainEqual(['ack', 'one', 5])
    await vi.waitFor(() => { expect(calls).toContainEqual(['ack', 'one', 5]) })
    expect(events.onParsed).toHaveBeenCalled()
    expect(text()).toContain('hello')
  })

  it('keeps output that overtakes the answer to spawn, and ignores strangers', async () => {
    const { link, data, spawned, text, calls } = setup()
    const started = link.start({ cols: 20, rows: 4 })
    data('early')
    data('other', 'two')
    await spawned(started)
    data('-late')
    await vi.waitFor(() => { expect(calls).toContainEqual(['ack', 'one', 5]) })
    expect(text()).toContain('early-late')
    expect(text()).not.toContain('other')
  })

  it('FX-09 sends what was typed before the shell was there, in order', async () => {
    const { link, calls, session, spawned } = setup()
    const started = link.start({ cols: 20, rows: 4 })
    session.input('l')
    session.input('s')
    await spawned(started)
    session.input('\r')
    expect(calls.filter(([kind]) => kind === 'write')).toEqual([['write', 'one', 'ls'], ['write', 'one', '\r']])
  })

  it('TERM-11 passes a new size on, also one that changed while the shell was starting', async () => {
    const { link, calls, spawned } = setup()
    const started = link.start({ cols: 20, rows: 4 })
    link.resize(30, 5)
    await spawned(started)
    link.resize(30, 5)
    link.resize(31, 5)
    expect(calls.filter(([kind]) => kind === 'resize')).toEqual([['resize', 'one', 30, 5], ['resize', 'one', 31, 5]])
  })

  it('FX-05 reports the exit only after all output has been parsed, then sends nothing more', async () => {
    const { link, calls, data, exit, spawned, events, session, text } = setup()
    await spawned(link.start({ cols: 20, rows: 4 }))
    let shownAtExit = ''
    events.onExit.mockImplementation(() => { shownAtExit = text() })
    data('bye')
    exit(3)
    expect(events.onExit).not.toHaveBeenCalled()
    await vi.waitFor(() => { expect(events.onExit).toHaveBeenCalledExactlyOnceWith(3) })
    expect(shownAtExit).toContain('bye')
    session.input('x')
    link.resize(9, 9)
    expect(calls.filter(([kind]) => kind === 'write' || kind === 'resize')).toEqual([])
  })

  it('SHELL-06 passes on that no shell could be started', async () => {
    const { link, failed, session, calls } = setup()
    const started = link.start({ cols: 20, rows: 4 })
    failed(new Error('no shell'))
    await expect(started).rejects.toThrow('no shell')
    session.input('x')
    expect(calls).toEqual([['spawn', 20, 4]])
  })

  it('CHAN-05 kills the shell when it is disposed of, and hears and says nothing more', async () => {
    const { link, calls, data, exit, spawned, session, events } = setup()
    await spawned(link.start({ cols: 20, rows: 4 }))
    data('in flight')
    events.onOutput.mockClear()
    link.dispose()
    link.dispose()
    data('late')
    exit(1)
    session.input('x')
    link.resize(9, 9)
    await new Promise((resolve) => { session.write('', () => { resolve(null) }) })
    expect(calls).toEqual([['spawn', 20, 4], ['kill', 'one']])
    expect(events.onOutput).not.toHaveBeenCalled()
    expect(events.onParsed).not.toHaveBeenCalled()
    expect(events.onExit).not.toHaveBeenCalled()
  })

  it('CHAN-05 kills a shell that was still starting as soon as it is there', async () => {
    const { link, calls, data, session, spawned, events } = setup()
    const started = link.start({ cols: 20, rows: 4 })
    session.input('rm -rf x\r')
    data('early')
    link.dispose()
    expect(calls).toEqual([['spawn', 20, 4]])
    await spawned(started)
    expect(calls).toEqual([['spawn', 20, 4], ['kill', 'one']])
    expect(events.onOutput).not.toHaveBeenCalled()
  })

  it('CHAN-05 does not report the end of a shell once it is disposed of', async () => {
    const { link, data, exit, spawned, session, events } = setup()
    await spawned(link.start({ cols: 20, rows: 4 }))
    data('bye')
    exit(0)
    link.dispose()
    await new Promise((resolve) => { session.write('', () => { resolve(null) }) })
    expect(events.onExit).not.toHaveBeenCalled()
  })

  it('CHAN-05 kills nothing when the shell has already ended', async () => {
    const { link, calls, exit, spawned, events } = setup()
    await spawned(link.start({ cols: 20, rows: 4 }))
    exit(0)
    await vi.waitFor(() => { expect(events.onExit).toHaveBeenCalled() })
    link.dispose()
    expect(calls).toEqual([['spawn', 20, 4]])
  })
})
