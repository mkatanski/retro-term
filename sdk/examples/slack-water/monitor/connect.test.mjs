import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FAKE_STATE } from '../../../../src/main/api/fake-page.ts'
import { LiveApi } from '../../../../src/main/api/live-api.ts'
import { createGame } from '../game.mjs'
import { placesOf } from '../text/draw.mjs'
import { openMonitor } from './monitor.mjs'

// The real client, and the socket and the parser of the app.

const SWEEP = 4000
/** There is no such tmux, so nobody's is asked. */
const TMUX = { TMUX: '/nowhere/default,1,0', TMUX_PANE: '%0' }
let api
beforeEach(() => { api = new LiveApi() })
afterEach(() => { api.stop() })

/** A game on its first page, with what main.mjs does for a monitor. */
function open(env) {
  const game = createGame({ seeds: () => 4711, columns: 80, rows: 24 })
  const show = () => monitor.show(game.view(), placesOf(game.view()))
  const monitor = openMonitor({ env, give(line) { game.give(line); show() } })
  const press = (name) => { game.press({ name }); show() }
  /** Between two sweeps everybody has time to answer, or to say no. */
  const sweeps = async (count) => {
    for (let index = 0; index < count; index += 1) {
      const events = game.pass(SWEEP)
      if (events) {
        show()
        monitor.play(events)
      }
      await setImmediate()
    }
  }
  show()
  return { game, monitor, press, sweeps }
}
const methods = () => api.page.calls.map(({ method }) => method)
const isConnected = (count = 1) => expect.poll(() => methods().filter((method) => method === 'hello').length).toBe(count)

/** A whole watch, and leaving. Nothing of it may throw or be written. */
async function playThrough(env, { game, monitor, press, sweeps } = open(env)) {
  const written = ['log', 'info', 'warn', 'error'].map((name) => vi.spyOn(console, name).mockImplementation(() => undefined))
  press('return')
  await sweeps(200)
  expect(game.view().cover).toBe('report')
  await monitor.close()
  for (const spy of written) {
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  }
}

describe('SW-40 without a monitor the game is the same game', () => {
  it('plays a watch without the variables', async () => {
    await playThrough({})
    expect(methods()).toEqual([])
  })

  it('plays a watch when programs are turned off in the settings, so that nobody is at the socket', async () => {
    const { env } = api.shell()
    api.service.turn(false)
    await playThrough(env)
  })

  it('plays a watch when the interface refuses it', async () => {
    await playThrough({ ...api.shell().env, RETRO_TERM_TOKEN: 'wrong' })
    expect(methods()).toEqual([])
  })

  it('REMOTE-46 plays a watch in tmux without it when the monitor is too old to know of parts, for the light would lie beside the text', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sw-'))
    const heard = []
    let connected = 0
    const server = createServer((socket) => {
      connected += 1
      socket.once('close', () => { connected -= 1 })
      socket.setEncoding('utf8').on('data', (lines) => {
        for (const line of lines.trim().split('\n')) {
          const { id, method } = JSON.parse(line)
          heard.push(method)
          socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, result: { protocol: 1, ...FAKE_STATE } })}\n`)
        }
      })
    })
    await new Promise((listening) => { server.listen(join(folder, 's'), listening) })
    const env = { ...TMUX, RETRO_TERM_SOCKET: join(folder, 's'), RETRO_TERM_TOKEN: 'token' }
    await playThrough(env)
    await expect.poll(() => [heard, connected]).toEqual([['hello'], 0])
    // Outside of tmux it is good enough.
    const { monitor } = open({ ...env, TMUX: undefined })
    await expect.poll(() => heard.length).toBeGreaterThan(2)
    await monitor.close()
    server.close()
    rmSync(folder, { recursive: true })
  })

  it('plays a watch when somebody listens who never answers, and does not wait for it at the end', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sw-'))
    const sockets = []
    const server = createServer((socket) => { sockets.push(socket) })
    await new Promise((listening) => { server.listen(join(folder, 's'), listening) })
    const opened = open({ RETRO_TERM_SOCKET: join(folder, 's'), RETRO_TERM_TOKEN: 'token' })
    await expect.poll(() => sockets.length).toBe(1)
    await playThrough({}, opened)
    for (const socket of sockets) socket.destroy()
    server.close()
    rmSync(folder, { recursive: true })
  })
})

describe('REMOTE-46 in tmux', () => {
  it('has its light there, and says first which part of the screen it has', async () => {
    const { press, monitor } = open({ ...api.shell().env, ...TMUX })
    await isConnected()
    press('return')
    await monitor.close()
    expect(methods().slice(0, 2)).toEqual(['hello', 'part.set'])
    expect(api.page.calls[1].part.marks).toMatch(/^[0-9a-f]{16}$/)
    expect(methods()).toContain('scene.show')
  })
})

describe('SW-42 the connection may end at any time', () => {
  it('goes on when it is cut in the middle of a sweep, and leaves', async () => {
    const { game, monitor, press, sweeps } = open(api.shell().env)
    await isConnected()
    press('return')
    await sweeps(3)
    game.pass(SWEEP / 2)
    api.service.turn(false)
    await expect.poll(() => api.page.gone.length).toBe(1)
    const { sweep } = game.view().world
    await sweeps(1)
    expect(game.view()).toMatchObject({ cover: null, world: { sweep: sweep + 1 } })
    await playThrough({}, { game, monitor, press: () => undefined, sweeps })
  })
})

describe('REMOTE-54 a monitor that comes back', () => {
  it('is a new one, which holds nothing, so all of it is shown again', async () => {
    const { monitor, press, sweeps } = open(api.shell().env)
    await isConnected()
    press('return')
    await sweeps(3)
    api.service.turn(false)
    await expect.poll(() => api.page.gone.length).toBe(1)
    await sweeps(2)
    api.page.calls.splice(0)
    api.service.turn(true)
    await expect.poll(methods, { timeout: 10_000 }).toContain('scene.show')
    await monitor.close()
    expect(new Set(api.page.calls.filter(({ method }) => method === 'scene.show').map(({ scene }) => scene.id))).toEqual(new Set(['dial', 'lighthouse', 'radar']))
    expect(methods()).toEqual(expect.arrayContaining(['monitor.set', 'keys.set', 'lamps.set']))
  }, 20_000)
})

describe('SW-43 a monitor that answers late', () => {
  it('gets what is to be seen now, and hears of each call in a form that it takes', async () => {
    const { monitor, press } = open(api.shell().env)
    // At once, before anybody can have answered.
    press('return')
    await isConnected()
    await monitor.close()
    // The app leaves out what it refuses, so all of them are named here.
    expect(api.page.calls.filter(({ method }) => method === 'scene.show').map(({ scene }) => scene.id).sort()).toEqual(['dial', 'lighthouse', 'radar'])
    expect(methods().sort()).toEqual(['effect.play', 'hello', 'idle.set', 'keys.set', 'lamps.set', 'monitor.set', 'scene.show', 'scene.show', 'scene.show'])
    // The coil is the last thing that is asked for, and then the connection ends, which gives everything back.
    expect(api.page.calls.at(-1)).toEqual({ method: 'effect.play', effect: 'degauss' })
    expect(api.page.gone).toHaveLength(1)
  })

  it('SW-45 pauses when another channel has been on the tube since before', async () => {
    const { env } = api.shell()
    const answer = api.page.answerTo.bind(api.page)
    api.page.answerTo = (request) => (request.call.method === 'hello' ? { ticket: request.ticket, result: { ...answer(request).result, shown: false } } : answer(request))
    const { game, monitor, press } = open(env)
    press('return')
    await expect.poll(() => game.view().cover).toBe('pause')
    await monitor.close()
    expect(api.page.calls.filter(({ method, on }) => method === 'idle.set' && on)).toEqual([])
  })
})
