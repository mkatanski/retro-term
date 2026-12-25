import { hostname } from 'node:os'
import type { PtyDataEvent, PtyExitEvent } from '@shared/ipc'
import type { ShellLaunch } from '../shell/shell-launch'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePty } from './fake-pty'
import { HIGH_WATER_CHARS } from './flow-control'
import { FLUSH_INTERVAL_MS } from './output-batcher'
import { PtyManager } from './pty-manager'
import { HANGUP_GRACE_MS, MOST_UNREAD, RESIZE_INTERVAL_MS } from './pty-session'

const LAUNCH: ShellLaunch = { file: '/bin/zsh', args: ['-l'], cwd: '/Users/me', env: { TERM: 'xterm-256color' }, name: 'zsh', integrated: true }

describe('PtyManager', () => {
  let ptys: FakePty[]
  let spawned: unknown[]
  let data: PtyDataEvent[]
  let exits: PtyExitEvent[]
  let alive: boolean
  let gone: string[]
  let requests: unknown[]
  let manager: PtyManager

  beforeEach(() => {
    vi.useFakeTimers()
    ptys = []
    spawned = []
    data = []
    exits = []
    alive = true
    gone = []
    requests = []
    manager = new PtyManager({
      launch: (request) => {
        requests.push(request)
        return LAUNCH
      },
      spawn: (launch, size) => {
        spawned.push([launch, size])
        const pty = new FakePty(100 + ptys.length)
        ptys.push(pty)
        return pty
      },
      isAlive: () => alive,
      onData: (event) => data.push(event),
      onExit: (event) => exits.push(event),
      onGone: (id) => gone.push(id),
      findJob: (pid) => Promise.resolve(pid === 101 ? 'sleep' : null),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function start(): { id: string; pty: FakePty } {
    const { id } = manager.spawn({ cols: 80, rows: 24 })
    const pty = ptys.at(-1)
    if (pty === undefined) throw new Error('nothing was spawned')
    return { id, pty }
  }

  it('SHELL-01 starts the shell in the requested size and describes the session', () => {
    const session = manager.spawn({ cols: 100, rows: 30 })
    expect(spawned).toEqual([[LAUNCH, { cols: 100, rows: 30 }]])
    expect(session).toEqual({ id: session.id, pid: 100, shell: 'zsh', integrated: true, host: hostname() })
    expect(session.id).not.toBe('')
  })

  it('SHELL-09 tells the launcher the id of the session and where it is to start', () => {
    const { id } = manager.spawn({ cols: 80, rows: 24, cwd: '/tmp' })
    const other = start()
    expect(requests).toEqual([{ id, cwd: '/tmp' }, { id: other.id, cwd: null }])
  })

  it('API-02 tells once when nothing belongs to a session any more', () => {
    const [ended, killed] = [start(), start()]
    ended.pty.exit({ exitCode: 0 })
    expect(gone).toEqual([ended.id])
    manager.kill(killed.id)
    killed.pty.exit({ exitCode: 0 })
    expect(gone).toEqual([ended.id, killed.id])
  })

  it('APP-11 knows the job of a shell, and those of all', async () => {
    const [idle, busy] = [start(), start()]
    expect(await manager.job(idle.id)).toBeNull()
    expect(await manager.job(busy.id)).toBe('sleep')
    expect(await manager.job('nobody')).toBeNull()
    expect(await manager.jobs()).toEqual(['sleep'])
  })

  it('gives every session its own id', () => {
    expect(start().id).not.toBe(start().id)
  })

  it('passes a failure to start on to the caller, and nothing belongs to that session', () => {
    const ids: string[] = []
    const broken = new PtyManager({
      launch: ({ id }) => {
        ids.push(id)
        return LAUNCH
      },
      spawn: () => {
        throw new Error('posix_spawnp failed.')
      },
      isAlive: () => true,
      onData: () => undefined,
      onExit: () => undefined,
      onGone: (id) => gone.push(id),
      findJob: () => Promise.resolve(null),
    })
    expect(() => broken.spawn({ cols: 80, rows: 24 })).toThrow('Could not start /bin/zsh: posix_spawnp failed.')
    expect(gone).toEqual(ids)
  })

  it('sends output and input to the right session', () => {
    const first = start()
    const second = start()
    first.pty.print('one')
    second.pty.print('two')
    manager.write(second.id, 'ls\r')
    expect(data).toEqual([
      { id: first.id, data: 'one' },
      { id: second.id, data: 'two' },
    ])
    expect(first.pty.calls).toEqual([])
    expect(second.pty.calls).toEqual(['write ls\r'])
  })

  it('NFR-09 drops answers that a program does not read, but nothing that was typed', () => {
    const { id, pty } = start()
    pty.unread = MOST_UNREAD - 1
    manager.write(id, '\x1b[?1;2c')
    pty.unread = MOST_UNREAD
    manager.write(id, '\x1b[?1;2c')
    manager.write(id, '\x03')
    manager.write(id, '\x1b[200~text\x1b[201~')
    expect(pty.calls).toEqual(['write \x1b[?1;2c', 'write \x03', 'write \x1b[200~text\x1b[201~'])
  })

  it('ignores ids it does not know', () => {
    const { pty } = start()
    manager.write('nope', 'x')
    manager.resize('nope', 10, 10)
    manager.ack('nope', 10)
    expect(pty.calls).toEqual([])
  })

  it('FX-05 delivers all output before the exit, then forgets the session', () => {
    const { id, pty } = start()
    pty.print('a')
    pty.print('bye')
    pty.exit({ exitCode: 3 })
    expect(data.map((event) => event.data).join('')).toBe('abye')
    expect(exits).toEqual([{ id, exitCode: 3 }])
    manager.write(id, 'late')
    expect(pty.calls).toEqual([])
  })

  it('reports a death by signal the way a shell does', () => {
    const { id, pty } = start()
    pty.exit({ exitCode: 0, signal: 9 })
    expect(exits).toEqual([{ id, exitCode: 137 }])
  })

  it('SHELL-07 stops reading a flood until the renderer has caught up', () => {
    const { id, pty } = start()
    pty.print('x'.repeat(HIGH_WATER_CHARS + 1))
    expect(pty.calls).toEqual(['pause'])
    manager.ack(id, HIGH_WATER_CHARS)
    expect(pty.calls).toEqual(['pause', 'resume'])
  })

  it('FX-05 reads the rest of the output when the shell ends while paused', () => {
    const { pty } = start()
    pty.print('x'.repeat(HIGH_WATER_CHARS + 1))
    vi.advanceTimersByTime(1000)
    expect(pty.calls).toEqual(['pause'])
    alive = false
    vi.advanceTimersByTime(60)
    expect(pty.calls).toEqual(['pause', 'resume'])
    vi.advanceTimersByTime(1000)
    expect(pty.calls).toEqual(['pause', 'resume'])
  })

  describe('TERM-11 resizing', () => {
    it('applies the first size at once and then at most one per interval, the last one always', () => {
      const { id, pty } = start()
      for (let cols = 81; cols <= 90; cols++) manager.resize(id, cols, 24)
      expect(pty.calls).toEqual(['resize 81x24'])
      vi.advanceTimersByTime(RESIZE_INTERVAL_MS)
      expect(pty.calls).toEqual(['resize 81x24', 'resize 90x24'])
      vi.advanceTimersByTime(10 * RESIZE_INTERVAL_MS)
      expect(pty.calls).toHaveLength(2)
    })

    it('does not bother the shell with the size it already has', () => {
      const { id, pty } = start()
      manager.resize(id, 80, 24)
      expect(pty.calls).toEqual([])
    })

    it('ends at the original size when a drag comes back to it', () => {
      const { id, pty } = start()
      manager.resize(id, 100, 24)
      manager.resize(id, 80, 24)
      vi.advanceTimersByTime(RESIZE_INTERVAL_MS)
      expect(pty.calls).toEqual(['resize 100x24', 'resize 80x24'])
    })
  })

  it('APP-06 hangs up every shell on quit and goes silent', async () => {
    const first = start()
    const second = start()
    first.pty.print('x'.repeat(HIGH_WATER_CHARS + 1))
    manager.resize(first.id, 90, 30)
    manager.resize(first.id, 91, 30)
    data.length = 0
    first.pty.calls.length = 0
    void manager.killAll()
    first.pty.print('late')
    first.pty.exit({ exitCode: 0, signal: 1 })
    second.pty.exit({ exitCode: 0, signal: 1 })
    await vi.advanceTimersByTimeAsync(10 * FLUSH_INTERVAL_MS + RESIZE_INTERVAL_MS)
    expect(first.pty.calls).toEqual(['kill SIGHUP', 'resume'])
    expect(second.pty.calls).toEqual(['kill SIGHUP'])
    expect(data).toEqual([])
    expect(exits).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('APP-06 ends a shell that does not react to the hangup', async () => {
    const [deaf, polite] = [start(), start()]
    let done = false
    void manager.killAll().then(() => { done = true })
    polite.pty.exit({ exitCode: 0, signal: 1 })
    await vi.advanceTimersByTimeAsync(HANGUP_GRACE_MS - 1)
    expect(deaf.pty.calls).toEqual(['kill SIGHUP'])
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(deaf.pty.calls).toEqual(['kill SIGHUP', 'kill SIGKILL'])
    expect(polite.pty.calls).toEqual(['kill SIGHUP'])
    expect(done).toBe(false)
    deaf.pty.exit({ exitCode: 0, signal: 9 })
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toBe(true)
    expect(exits).toEqual([])
  })

  it('APP-06 also waits for shells that lost their page earlier, and not at all without any', async () => {
    await manager.killAll()
    const { pty } = start()
    void manager.killAll()
    let done = false
    void manager.killAll().then(() => { done = true })
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toBe(false)
    pty.exit({ exitCode: 0 })
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toBe(true)
  })

  it('CHAN-05 hangs up on one shell and leaves the others alone', async () => {
    const [first, second] = [start(), start()]
    manager.kill(first.id)
    manager.kill(first.id)
    manager.kill('nobody')
    first.pty.print('late')
    second.pty.print('here')
    first.pty.exit({ exitCode: 0, signal: 1 })
    await vi.advanceTimersByTimeAsync(10 * FLUSH_INTERVAL_MS)
    expect(first.pty.calls).toEqual(['kill SIGHUP'])
    expect(second.pty.calls).toEqual([])
    expect(data.map(({ id }) => id)).toEqual([second.id])
    expect(exits).toEqual([])
  })
})
