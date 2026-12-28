import { execFile, spawn } from 'node:child_process'
import { existsSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { promisify } from 'node:util'
import { API_ERRORS } from '@shared/api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiService } from './api-service'
import { FAKE_STATE } from './fake-page'
import { LiveApi, RawClient } from './live-api'

const run = promisify(execFile)

describe('the interface on a real socket', () => {
  let api: LiveApi
  const clients: RawClient[] = []
  const connect = (path: string): RawClient => {
    const client = new RawClient(path)
    clients.push(client)
    return client
  }

  beforeEach(() => {
    api = new LiveApi()
  })
  afterEach(() => {
    for (const client of clients.splice(0)) client.socket.destroy()
    api.stop()
  })

  it('API-01 lies in a folder of its own that nobody else can enter, and leaves nothing behind', () => {
    const { socket } = api.shell()
    expect(statSync(socket).isSocket()).toBe(true)
    expect(statSync(socket).mode & 0o777).toBe(0o600)
    expect(statSync(dirname(socket)).mode & 0o777).toBe(0o700)
    expect(readdirSync(dirname(dirname(socket)))).toHaveLength(1)
    api.service.dispose()
    expect(readdirSync(dirname(dirname(socket)))).toEqual([])
  })

  it('API-02 greets, answers and tells', async () => {
    const { socket, token } = api.shell('one')
    const client = connect(socket)
    client.call(1, 'hello', { token, name: 'test' })
    client.call(2, 'osd.show', { label: 'ZAŻÓŁĆ' })
    expect(await client.receive(2)).toMatchObject([{ id: 1, result: { protocol: 2, cols: 80 } }, { id: 2, result: null }])
    expect(api.page.requests).toMatchObject([{ session: 'one', call: { name: 'test' } }, { session: 'one', call: { label: 'ZAŻÓŁĆ' } }])
    api.tellAll({ name: 'resize', cols: 90, rows: 30 })
    expect((await client.receive(3))[2]).toEqual({ jsonrpc: '2.0', method: 'resize', params: { cols: 90, rows: 30 } })
  })

  it('API-04 notices that a client has died', async () => {
    const { socket, token } = api.shell()
    const client = spawn('/usr/bin/nc', ['-U', socket], { stdio: ['pipe', 'ignore', 'ignore'] })
    client.stdin.write(`{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":"${token}"}}\n`)
    await api.page.waitFor(({ call }) => call.method === 'hello')
    client.kill('SIGKILL')
    await expect.poll(() => api.page.gone).toEqual([1])
  })

  it('API-03 answers everything that came before the end of the input, as from printf ... | nc -U', async () => {
    const { env } = api.shell()
    const { stdout } = await run('/bin/sh', ['-c', `
      { printf '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":"%s","keep":true}}\\n' "$RETRO_TERM_TOKEN"
        printf '{"jsonrpc":"2.0","id":2,"method":"effect.play","params":{"name":"glitch"}}'; } | /usr/bin/nc -U "$RETRO_TERM_SOCKET"`], { env })
    expect(stdout.trimEnd().split('\n').map((line): unknown => JSON.parse(line))).toMatchObject([{ id: 1 }, { id: 2, result: { played: true } }])
    expect(api.page.gone).toEqual([])
  })

  it('CHAN-10 a closed channel is none for programs: they are let go, and only when it is back they may return', async () => {
    const { socket, token } = api.shell('one')
    const client = connect(socket)
    client.call(1, 'hello', { token })
    await client.receive(1)
    api.service.rest('one', true)
    await client.closed
    expect(api.page.gone).toEqual([1])

    const early = connect(socket)
    early.call(1, 'hello', { token })
    expect(await early.receive(1)).toMatchObject([{ id: 1, error: { code: API_ERRORS.token } }])
    await early.closed
    // Another shell has nothing to do with it.
    const other = connect(socket)
    other.call(1, 'hello', { token: api.shell('two').token })
    expect(await other.receive(1)).toMatchObject([{ id: 1, result: { protocol: 2 } }])

    api.service.rest('one', false)
    const back = connect(socket)
    back.call(1, 'hello', { token })
    expect(await back.receive(1)).toMatchObject([{ id: 1, result: { protocol: 2 } }])
  })

  it('API-02 a shell that has ended takes its programs and its token along', async () => {
    const { socket, token } = api.shell('one')
    const client = connect(socket)
    client.call(1, 'hello', { token })
    await client.receive(1)
    api.service.endSession('one')
    await client.closed
    expect(api.page.gone).toEqual([1])

    const late = connect(socket)
    late.call(1, 'hello', { token })
    expect(await late.receive(1)).toMatchObject([{ id: 1, error: { code: API_ERRORS.token } }])
    await late.closed
  })

  it('API-07 there is no socket while it is off, and the same token works when it is on again', async () => {
    const { socket, token } = api.shell()
    const client = connect(socket)
    client.call(1, 'hello', { token })
    await client.receive(1)
    api.service.turn(false)
    expect(existsSync(socket)).toBe(false)
    await client.closed
    expect(api.page.gone).toEqual([1])

    api.service.turn(true)
    api.service.turn(true)
    const again = connect(socket)
    again.call(1, 'hello', { token })
    expect(await again.receive(1)).toMatchObject([{ id: 1, result: {} }])
  })

  it('API-07 listens again although its folder was cleared away meanwhile', async () => {
    const { socket, token } = api.shell()
    api.service.turn(false)
    rmdirSync(dirname(socket))
    api.service.turn(true)
    await vi.waitFor(() => { expect(statSync(socket).mode & 0o777).toBe(0o600) })
    expect(statSync(dirname(socket)).mode & 0o777).toBe(0o700)
    const client = connect(socket)
    client.call(1, 'hello', { token })
    expect(await client.receive(1)).toMatchObject([{ id: 1, result: {} }])
  })

  it('API-07 can be turned on once more when it could not listen', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    const { socket } = api.shell()
    api.service.turn(false)
    // Something of the same name is in the way.
    rmdirSync(dirname(socket))
    writeFileSync(dirname(socket), '')
    api.service.turn(true)
    await vi.waitFor(() => { expect(warn).toHaveBeenCalled() })
    warn.mockRestore()
    rmSync(dirname(socket))
    api.service.turn(true)
    await vi.waitFor(() => { expect(existsSync(socket)).toBe(true) })
  })

  it('API-08 stops reading from a client that sends without end, and lives on', async () => {
    const { socket, token } = api.shell()
    const flood = connect(socket)
    flood.call(1, 'hello', { token })
    await flood.receive(1)
    flood.socket.write('x'.repeat(64 * 1024 * 1024))
    const [before, started] = [process.memoryUsage().external, performance.now()]
    const other = connect(socket)
    for (let id = 1; id <= 50; id += 1) {
      other.call(id, id === 1 ? 'hello' : 'monitor.get', id === 1 ? { token } : undefined)
      await other.receive(id)
    }
    expect(performance.now() - started).toBeLessThan(2_000)
    // Most of it still waits in the client.
    expect(flood.socket.writableLength).toBeGreaterThan(50 * 1024 * 1024)
    expect(process.memoryUsage().external - before).toBeLessThan(20 * 1024 * 1024)
  })

  it('API-08 lets one go that asks and never reads', async () => {
    const { socket, token } = api.shell()
    const deaf = connect(socket)
    deaf.socket.pause()
    deaf.call(1, 'hello', { token })
    await api.page.waitFor(() => true)
    for (let count = 0; count < 12_000; count += 1) {
      api.service.notify({ client: 1, event: { name: 'values', values: FAKE_STATE.values } })
      if (api.page.gone.length > 0) break
    }
    expect(api.page.gone).toEqual([1])
  })

  it('starts without the interface where there is no folder for it', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    const service = createApiService({ folders: ['/missing'], onRequest: () => undefined, onGone: () => undefined })
    service.turn(true)
    expect(service.variables('one')).toEqual({})
    service.dispose()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
