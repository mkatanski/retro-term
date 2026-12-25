import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { API_ERRORS, type ApiCall } from '@shared/api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connect, isRetroTerm, RetroTermError, type Monitor } from '../../../sdk/retro-term.mjs'
import { FAKE_STATE } from './fake-page'
import { LiveApi } from './live-api'

let api: LiveApi
beforeEach(() => {
  api = new LiveApi()
})
afterEach(() => {
  api.stop()
})

const problem = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise
  } catch (error) {
    if (error instanceof RetroTermError) return [error.code, error.message]
    throw error
  }
  return null
}

describe('API-09 the client for Node', () => {
  const asked = (): ApiCall[] => api.page.calls.filter(({ method }) => method !== 'hello')

  it('connects, knows the monitor and leaves', async () => {
    const { env } = api.shell()
    expect(isRetroTerm(env)).toBe(true)
    const monitor = await connect({ name: 'game', env })
    expect(api.page.calls).toEqual([{ method: 'hello', name: 'game' }])
    expect([monitor.protocol, monitor.isOpen]).toEqual([1, true])
    expect(monitor.state).toMatchObject(FAKE_STATE)
    await monitor.close()
    expect(monitor.isOpen).toBe(false)
    expect(api.page.gone).toEqual([1])
  })

  it('has a method for every call', async () => {
    const monitor = await connect({ env: api.shell().env })
    const results = [
      await monitor.get(), await monitor.set({ phosphor: 'green', load: null }), await monitor.effect('glitch'), await monitor.sound('ping'),
      await monitor.lamps({ fault: 1 }), await monitor.keys({ 1: { legend: 'SCAN' }, 2: null }), await monitor.osd('TRACE', 40), await monitor.osd('DONE'),
      await monitor.show({ id: 'x', elements: [{ type: 'dot', at: [1, 1] }] }), await monitor.update({ id: 'x', push: { c: [1] } }),
      await monitor.remove('x'), await monitor.remove(), await monitor.idle(true), await monitor.release(),
    ]
    expect(results).toEqual([FAKE_STATE, null, { played: true }, { played: true }, ...Array.from({ length: 10 }, () => null)])
    expect(asked()).toMatchObject([
      { method: 'monitor.get' }, { method: 'monitor.set', values: { phosphor: 'green', load: null } }, { method: 'effect.play', effect: 'glitch' },
      { method: 'sound.play', sound: 'ping' }, { method: 'lamps.set', lamps: { fault: 1 } }, { method: 'keys.set', keys: { 1: { legend: 'SCAN' }, 2: null } },
      { method: 'osd.show', label: 'TRACE', value: 40 }, { method: 'osd.show', label: 'DONE', value: '' }, { method: 'scene.show', scene: { id: 'x' } },
      { method: 'scene.update', update: { push: [{ id: 'c', values: [1] }] } }, { method: 'scene.remove', id: 'x' }, { method: 'scene.remove', id: null },
      { method: 'idle.set', on: true }, { method: 'release' },
    ])
    await monitor.close()
  })

  it('hands on what the monitor says is wrong', async () => {
    const monitor = await connect({ env: api.shell().env })
    expect(await problem(monitor.set({ brightness: 7 }))).toEqual([API_ERRORS.params, 'brightness must be a number from 0 to 1'])
    api.page.refusals.set('scene.update', 'There is no scene x')
    expect(await problem(monitor.update({ id: 'x' }))).toEqual([API_ERRORS.refused, 'There is no scene x'])
    expect(await problem(monitor.call('scene.fly', { up: true }))).toMatchObject([API_ERRORS.method, expect.stringMatching(/^There is no method scene\.fly/)])
    expect(await problem(monitor.show({ id: 'x'.repeat(300_000) }))).toEqual(['TOO_LONG', 'A message has at most 262144 bytes'])
    expect(await monitor.release()).toBeNull()
    await monitor.close()
  })

  it('hears events and keeps its state by them', async () => {
    const monitor = await connect({ env: api.shell().env })
    const seen: unknown[] = []
    const stop = monitor.on('key', (event) => seen.push(event))
    monitor.on('resize', (event) => seen.push(event))
    api.tellAll({ name: 'key', key: 2, action: 'press' })
    api.tellAll({ name: 'resize', cols: 100, rows: 40 })
    api.tellAll({ name: 'idle', idle: true })
    api.tellAll({ name: 'shown', shown: false })
    api.tellAll({ name: 'values', values: { ...FAKE_STATE.values, phosphor: 'p7' } })
    // Its answer comes behind them.
    await monitor.release()
    expect(seen).toEqual([{ key: 2, action: 'press' }, { cols: 100, rows: 40 }])
    expect(monitor.state).toMatchObject({ channel: 1, cols: 100, rows: 40, idle: true, shown: false, values: { phosphor: 'p7' } })
    stop()
    api.tellAll({ name: 'key', key: 3, action: 'press' })
    await monitor.release()
    expect(seen).toHaveLength(2)
    await monitor.close()
  })

  it('tells without waiting, and nobody minds when nobody is there', async () => {
    const monitor = await connect({ env: api.shell().env })
    monitor.tell('monitor.set', { glow: 1 })
    monitor.tell('monitor.set', { glow: 7 })
    await monitor.close()
    expect(asked()).toEqual([{ method: 'monitor.set', values: { glow: 1 } }])
    monitor.tell('release')
  })

  it('gets its answers before it leaves', async () => {
    const monitor = await connect({ env: api.shell().env })
    const [answer] = await Promise.all([monitor.get(), monitor.close()])
    expect(answer).toEqual(FAKE_STATE)
  })

  it('says why it cannot connect', async () => {
    expect(isRetroTerm({})).toBe(false)
    expect(await problem(connect({ env: {} }))).toEqual(['OUTSIDE', 'This program does not run in Retro-Term'])
    const { env } = api.shell()
    expect(await problem(connect({ env: { ...env, RETRO_TERM_TOKEN: 'wrong' } }))).toEqual([API_ERRORS.token, 'No open channel has this token'])
    api.service.turn(false)
    expect(await problem(connect({ env }))).toMatchObject(['UNREACHABLE', expect.stringContaining('Programs may be turned off in its settings')])
  })

  it('notices that the monitor has hung up', async () => {
    const monitor = await connect({ env: api.shell().env })
    const closed = vi.fn()
    monitor.on('close', closed)
    const waiting = problem(monitor.get())
    api.service.turn(false)
    expect(await waiting).toEqual(['CLOSED', 'The monitor has hung up'])
    await expect.poll(() => closed.mock.calls).toEqual([[{ expected: false }]])
    expect(await problem(monitor.get())).toEqual(['CLOSED', 'The monitor has hung up'])
    await monitor.close()
  })

  it('holds things for the shell with keep', async () => {
    const { env } = api.shell()
    const monitor: Monitor = await connect({ keep: true, env })
    await monitor.close()
    expect(api.page.gone).toEqual([])
  })
})

const hasPython = spawnSync('python3', ['--version']).status === 0

describe('API-09 the examples', () => {
  function start(program: string, name: string, ...args: string[]) {
    const child = spawn(program, [resolve('sdk/examples', name), ...args], { env: { PATH: process.env.PATH, ...api.shell().env } })
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text: string) => { output += text })
    const code = new Promise<number | null>((done) => child.once('close', done))
    return { child, code, read: () => output }
  }

  /** Ctrl+C, after which nothing may be left. */
  async function interrupt({ child, code }: ReturnType<typeof start>): Promise<void> {
    child.kill('SIGINT')
    expect(await code).toBe(0)
    expect(api.page.gone).toEqual([1])
  }

  it('sonar.mjs shows contacts that move', async () => {
    const example = start(process.execPath, 'sonar.mjs')
    await api.page.waitFor(({ call }) => call.method === 'scene.show' && call.scene.opaque && call.scene.elements[0]?.type === 'sonar')
    const places: number[] = []
    await api.page.waitFor(({ call }) => {
      if (call.method !== 'scene.update') return false
      const [sonar] = call.update.set
      if (sonar?.type === 'sonar') places.push(sonar.echoes[0]?.distance ?? 0)
      return new Set(places).size > 1
    })
    await interrupt(example)
    expect(example.read()).toBe('\x1b[?1049h\x1b[?25l\x1b[?25h\x1b[?1049l')
  })

  it('sonar.mjs --idle takes the place of the process radar', async () => {
    const example = start(process.execPath, 'sonar.mjs', '--idle')
    await api.page.waitFor(({ call }) => call.method === 'idle.set' && call.on)
    expect(api.page.calls).toContainEqual(expect.objectContaining({ method: 'scene.show', scene: expect.objectContaining({ place: 'idle' }) as unknown }))
    await interrupt(example)
    expect(example.read()).toBe('')
  })

  it('chart.mjs pushes values', async () => {
    const example = start(process.execPath, 'chart.mjs')
    const { call } = await api.page.waitFor((request) => request.call.method === 'scene.update')
    const pushed = call.method === 'scene.update' ? call.update.push[0]?.values[0] : undefined
    expect(pushed).toBeGreaterThanOrEqual(0)
    expect(pushed).toBeLessThanOrEqual(100)
    await interrupt(example)
  })

  it('keys.mjs claims the keys and does something for each, until the last', async () => {
    const example = start(process.execPath, 'keys.mjs')
    await api.page.waitFor(({ call }) => call.method === 'keys.set' && call.keys[5]?.legend === 'QUIT')
    const press = (key: number): void => {
      api.tellAll({ name: 'key', key, action: 'press' })
      api.tellAll({ name: 'key', key, action: 'release' })
    }
    for (const key of [1, 2, 3, 4]) press(key)
    await api.page.waitFor(({ call }) => call.method === 'effect.play')
    await api.page.waitFor(({ call }) => call.method === 'monitor.set' && call.values.phosphor === 'green')
    await api.page.waitFor(({ call }) => call.method === 'monitor.set' && call.values.load === 0.25)
    await api.page.waitFor(({ call }) => call.method === 'lamps.set' && call.lamps.fault === 1)
    press(5)
    expect(await example.code).toBe(0)
    expect(example.read()).toContain('key 5: QUIT')
    expect(api.page.gone).toEqual([1])
  })

  it('say so when they are started elsewhere, and end when the monitor hangs up', async () => {
    const example = start(process.execPath, 'chart.mjs')
    await api.page.waitFor(({ call }) => call.method === 'scene.show')
    api.service.turn(false)
    expect(await example.code).toBe(0)
    const { stderr, status } = spawnSync(process.execPath, [resolve('sdk/examples/chart.mjs')], { env: {}, encoding: 'utf8' })
    expect([stderr, status]).toEqual(['chart: This program does not run in Retro-Term\n', 1])
  })

  it.skipIf(!hasPython)('hello.py needs no library', async () => {
    const example = start('python3', 'hello.py')
    await api.page.waitFor(({ call }) => call.method === 'scene.show')
    example.child.stdin.end('\n')
    expect(await example.code).toBe(0)
    expect(example.read()).toContain('Channel 1, 80 x 24')
    await expect.poll(() => api.page.gone).toEqual([1])
  })
})
