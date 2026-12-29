import { API_LIMITS, API_PROTOCOL, encodeEnd, encodeHi, STREAM_VERSION } from '@shared/api'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { connect, type FollowOptions, type Following, type Monitor } from '../../../sdk/retro-term.mjs'
import { FAKE_STATE } from './fake-page'
import { LiveApi } from './live-api'
import { digest, follow, givenOf, PlayerTerminal, settle } from './player-terminal'

/** Has the monitor already. */
async function lit(): Promise<{ readonly terminal: PlayerTerminal; readonly following: Following; readonly light: Monitor }> {
  const terminal = new PlayerTerminal()
  const following = terminal.follow()
  await terminal.clock.pass(100)
  const { light } = terminal
  if (light === undefined) throw new Error('There is no monitor')
  return { terminal, following, light }
}

/** The one of the last `open`, as main makes it. */
function secretIn(terminal: PlayerTerminal): string {
  const open = terminal.heard.findLast((message) => message.kind === 'open')
  return digest(`${open?.key ?? ''}${givenOf(terminal.hellos)}`)
}

const problem = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => null, (error: unknown) => (error as { code: unknown }).code)

describe('REMOTE-50 followMonitor through the terminal', () => {
  it('asks, opens with the secret, and hands on a monitor that knows how things are', async () => {
    const { terminal, light } = await lit()
    expect(terminal.written.startsWith(`\x1b]1979;hello;1;${terminal.seal}\x1b\\`)).toBe(true)
    expect(terminal.heard[0]).toEqual({ kind: 'hello', version: STREAM_VERSION, seal: terminal.seal, isTmux: false })
    const [, opening] = terminal.heard
    const { key, text } = opening?.kind === 'open' ? opening : { key: '', text: '' }
    expect(opening).toMatchObject({ kind: 'open', secret: digest(key + givenOf(1)) })
    expect(JSON.parse(text)).toEqual({ name: 'harbour', protocol: API_PROTOCOL, part: null })
    expect(terminal.seen).toEqual([true])
    expect([light.protocol, light.isOpen]).toEqual([API_PROTOCOL, true])
    expect(light.state).toMatchObject(FAKE_STATE)
    // Nobody has typed `hi`.
    expect(terminal.typed).toBe('')
  })

  it('carries calls, answers and events', async () => {
    const { terminal, light } = await lit()
    const keys: unknown[] = []
    light.on('key', (event) => keys.push(event))
    const set = light.set({ phosphor: 'green' })
    light.tell('effect.play', { name: 'glitch' })
    await settle()
    expect(await set).toBeNull()
    expect(terminal.calls).toEqual([
      { jsonrpc: '2.0', id: 1, method: 'monitor.set', params: { phosphor: 'green' } }, { jsonrpc: '2.0', method: 'effect.play', params: { name: 'glitch' } },
    ])
    terminal.type('w')
    terminal.say({ method: 'key', params: { key: 2, action: 'press' } })
    terminal.type('a')
    terminal.say({ method: 'resize', params: { cols: 100, rows: 40 } })
    await settle()
    expect(keys).toEqual([{ key: 2, action: 'press' }])
    expect(light.state).toMatchObject({ cols: 100, rows: 40 })
    expect(terminal.typed).toBe('wa')
  })

  it('writes JSON in ASCII, since other characters would end the sequence, and nothing that is too long', async () => {
    const { terminal, light } = await lit()
    const label = 'zażółć \u009c 🙂 \x7f'
    light.tell('osd.show', { label })
    await settle()
    expect(terminal.calls).toMatchObject([{ params: { label } }])
    const between = terminal.written.replaceAll('\x1b]', '').replaceAll('\x1b\\', '')
    expect([...between].every((char) => char >= ' ' && char <= '~')).toBe(true)
    expect(await problem(light.osd('ż'.repeat(API_LIMITS.lineBytes / 6)))).toBe('TOO_LONG')
    expect(await light.release()).toBeNull()
  })

  it('asks nothing before the keyboard is raw, and then at once', async () => {
    const terminal = new PlayerTerminal()
    terminal.stdin.isRaw = false
    terminal.follow()
    await terminal.clock.pass(5_000)
    expect(terminal.written).toBe('')
    terminal.stdin.isRaw = true
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true])
  })

  it('asks once in another terminal, and nothing else: what that says goes to the program, which may have asked it', async () => {
    const terminal = new PlayerTerminal()
    terminal.isRetroTerm = false
    terminal.follow()
    await terminal.clock.pass(20_000)
    expect(terminal.kinds()).toEqual(['hello'])
    expect(terminal.seen).toEqual([])
    terminal.type('\x1b[?62;22c\x1b')
    await settle()
    expect(terminal.typed).toBe('\x1b[?62;22c\x1b')
  })

  it('takes a `hi` that comes late, for a busy Mac looks long at who is there, but not one after five seconds', async () => {
    for (const [seconds, isTaken] of [[2, true], [4.9, true], [5.1, false]] as const) {
      const terminal = new PlayerTerminal()
      terminal.isRetroTerm = false
      terminal.follow()
      await terminal.clock.pass(seconds * 1_000)
      expect(terminal.kinds()).toEqual(['hello'])
      const [hello] = terminal.heard
      terminal.isRetroTerm = true
      terminal.hellos = 1
      terminal.seal = hello?.kind === 'hello' ? hello.seal : ''
      terminal.type(encodeHi(terminal.tag, givenOf(1)))
      await terminal.clock.pass(100)
      expect(terminal.seen, `after ${seconds} s`).toEqual(isTaken ? [true] : [])
      expect(terminal.typed).toBe('')
    }
  })

  it('gives up after five seconds without any answer', async () => {
    const terminal = new PlayerTerminal()
    terminal.stdout.removeAllListeners('data')
    let written = ''
    terminal.stdout.on('data', (piece: Buffer) => { written += piece.toString() })
    terminal.follow()
    await terminal.clock.pass(5_100)
    const [, seal = ''] = /hello;1;([0-9a-f]{32})/.exec(written) ?? []
    terminal.type(encodeHi(seal.slice(0, 8), givenOf(1)))
    await terminal.clock.pass(100)
    expect(written).toBe(`\x1b]1979;hello;1;${seal}\x1b\\`)
    expect(terminal.typed).toBe('')
  })

  it('drops a hi that it has not asked for', async () => {
    const { terminal } = await lit()
    terminal.type(encodeHi(terminal.tag, givenOf(77)))
    await terminal.clock.pass(2_000)
    expect(terminal.kinds().filter((kind) => kind === 'open')).toHaveLength(1)
    expect(terminal.heard.at(-1)).toEqual({ kind: 'here', secret: secretIn(terminal), number: 0, typed: { keys: 0, orders: 0, receipt: terminal.receipts.at(-1) } })
  })

  it('takes a reason that it does not know for a no, and passes over words that a later monitor may say', async () => {
    const { terminal } = await lit()
    terminal.type(`\x1b]1979;later:${terminal.tag}:x\x1b\\`)
    await terminal.clock.pass(2_000)
    expect(terminal.seen).toEqual([true])
    terminal.type(`\x1b]1979;end:${terminal.tag}:tired\x1b\\`)
    await terminal.clock.pass(20_000)
    expect(terminal.seen).toEqual([true, false])
    expect(terminal.count('hello')).toBe(1)
    expect(terminal.typed).toBe('')
  })

  it('stays text without a terminal, and in screen, which would show what is meant for tmux', async () => {
    const cases: { readonly env?: FollowOptions['env']; readonly stdin?: boolean; readonly stdout?: boolean }[] = [
      { env: { TERM: 'screen.xterm', STY: '1.ttys001.mac' } }, { stdin: false }, { stdout: false }, { env: { TERM: 'tmux-256color' }, stdin: false },
    ]
    for (const { env = {}, stdin = true, stdout = true } of cases) {
      const terminal = new PlayerTerminal()
      terminal.stdin.isTTY = stdin
      terminal.stdout.isTTY = stdout
      terminal.follow({ env })
      terminal.type(`w\x1b${encodeEnd('00000000', 'off')}`)
      await terminal.clock.pass(6_000)
      expect(terminal.written).toBe('')
      expect(terminal.seen).toEqual([])
      // Not looked at, and so not kept waiting either.
      expect(terminal.typed).toBe(`w\x1b${encodeEnd('00000000', 'off')}`)
    }
  })

  it('gives text where the keyboard gives text', async () => {
    const terminal = new PlayerTerminal()
    terminal.stdin.setEncoding('utf8')
    const { input } = follow({ env: {}, stdin: terminal.stdin, stdout: terminal.stdout }, () => undefined, terminal.clock)
    const typed: unknown[] = []
    input.on('data', (keys) => typed.push(keys))
    terminal.type('ż')
    await settle()
    await settle()
    expect(typed).toEqual(['ż'])
  })

  it('ends its input with the keyboard', async () => {
    const { terminal, following } = await lit()
    const ended = new Promise((resolve) => { following.input.on('end', resolve) })
    terminal.stdin.end('q')
    await ended
    expect(terminal.typed).toBe('q')
  })
})

describe('REMOTE-51 the keyboard belongs to the program', () => {
  /** Follows without listening to the keyboard. */
  const quietly = (terminal: PlayerTerminal): Following => follow({ env: {}, stdin: terminal.stdin, stdout: terminal.stdout }, (monitor) => { terminal.seen.push(monitor !== undefined) }, terminal.clock)

  it('whoever begins to listen when the conversation is over hears every key', async () => {
    const terminal = new PlayerTerminal()
    terminal.isRetroTerm = false
    const { input } = quietly(terminal)
    await terminal.clock.pass(200)
    input.on('data', (keys: Buffer) => { terminal.typed += keys.toString() })
    terminal.type('a')
    await terminal.clock.pass(100)
    input.pause()
    terminal.type('b')
    await terminal.clock.pass(100)
    expect(terminal.typed).toBe('a')
    input.resume()
    terminal.type('c')
    await terminal.clock.pass(100)
    expect(terminal.typed).toBe('abc')
  })

  it('it is left alone until it is raw, so that a program that only prints can end', async () => {
    const terminal = new PlayerTerminal()
    terminal.stdin.isRaw = false
    quietly(terminal)
    await terminal.clock.pass(1_000)
    expect([terminal.stdin.listenerCount('data'), terminal.written]).toEqual([0, ''])
    terminal.stdin.isRaw = true
    await terminal.clock.pass(200)
    expect(terminal.seen).toEqual([true])
  })

  it.each(['end', 'close', 'error'] as const)('with its %s the monitor has gone, and nobody waits for an answer', async (how) => {
    const { terminal, following, light } = await lit()
    following.input.on('error', () => undefined)
    let closed = 0
    light.on('close', ({ expected }) => { closed += expected ? 0 : 1 })
    terminal.isRetroTerm = false
    const waits = light.get().then(() => 'answered', (error: Error & { code?: unknown }) => error.code)
    if (how === 'end') terminal.stdin.end()
    else terminal.stdin.destroy(how === 'error' ? new Error('gone') : undefined)
    await terminal.clock.pass(100)
    expect([await waits, light.isOpen, closed, terminal.seen]).toEqual(['CLOSED', false, 1, [true, false]])
    await expect(light.get()).rejects.toMatchObject({ code: 'CLOSED' })
    const { written } = terminal
    await terminal.clock.pass(5_000)
    expect(terminal.written).toBe(written)
  })
})

describe('REMOTE-14 the player has said no', () => {
  it('the listener is not called, and nobody asks again', async () => {
    const terminal = new PlayerTerminal()
    terminal.says = 'nothing'
    terminal.follow()
    await terminal.clock.pass(2_500)
    // Whoever is still to be answered is there, too.
    expect(terminal.kinds()).toEqual(['hello', 'open', 'here', 'here'])
    terminal.end('refused')
    await terminal.clock.pass(20_000)
    expect(terminal.kinds()).toEqual(['hello', 'open', 'here', 'here'])
    expect(terminal.seen).toEqual([])
    terminal.type('w')
    await settle()
    expect(terminal.typed).toBe('w')
  })

  it('an error instead of the monitor is a no as well', async () => {
    const terminal = new PlayerTerminal()
    terminal.says = 'nothing'
    terminal.follow()
    await terminal.clock.pass(100)
    terminal.say({ id: 'open', error: { code: -32000, message: 'There are 32 programs already' } })
    await terminal.clock.pass(5_000)
    expect(terminal.kinds()).toEqual(['hello', 'open'])
    expect(terminal.seen).toEqual([])
  })
})

describe('REMOTE-16 the player takes the monitor back', () => {
  it('the listener hears of it, open calls fail, and nobody asks again', async () => {
    const { terminal, light } = await lit()
    const closed: unknown[] = []
    light.on('close', (event) => closed.push(event))
    terminal.isRetroTerm = false
    const call = problem(light.get())
    terminal.end('off')
    expect(await call).toBe('CLOSED')
    expect(closed).toEqual([{ expected: false }])
    expect([terminal.seen, light.isOpen]).toEqual([[true, false], false])
    await terminal.clock.pass(20_000)
    expect(terminal.kinds()).toEqual(['hello', 'open', 'call'])
    expect(await problem(light.release())).toBe('CLOSED')
  })
})

describe('REMOTE-43 calls that nobody answers', () => {
  it('do not pile up without end: beyond 10,000 the oldest is given up, and the others still get their answer', async () => {
    const { terminal, light } = await lit()
    terminal.isRetroTerm = false
    const ends: unknown[] = []
    for (let count = 0; count < 10_002; count += 1) {
      light.osd(`${count}`).then(() => { ends.push(count) }, ({ code }: { readonly code: unknown }) => { ends.push([count, code]) })
    }
    await settle()
    expect(ends).toEqual([[0, 'CLOSED'], [1, 'CLOSED']])
    // An answer to one that was given up means nothing any more.
    terminal.say({ id: 1, result: null })
    terminal.say({ id: 3, result: null })
    await terminal.clock.pass(100)
    expect(ends.slice(2)).toEqual([2])
    expect(light.isOpen).toBe(true)
  })
})

describe('REMOTE-43 receipts without tmux', () => {
  it('are told within a second, also while the program makes calls all the time', async () => {
    const { terminal, light } = await lit()
    terminal.say({ method: 'shown', params: { shown: true } })
    for (let count = 0; count < 12; count += 1) {
      light.tell('release')
      await terminal.clock.pass(100)
    }
    expect(terminal.heard.findLast((message) => message.kind === 'here')).toMatchObject({ typed: { keys: 0, orders: 0, receipt: terminal.receipts.at(-1) } })
  })
})

describe('REMOTE-30 the client is heard', () => {
  it('every second, unless it has said something else', async () => {
    const { terminal, light } = await lit()
    await terminal.clock.pass(3_000)
    expect(terminal.kinds()).toEqual(['hello', 'open', 'here', 'here', 'here'])
    for (let count = 0; count < 5; count += 1) {
      light.tell('release')
      await terminal.clock.pass(900)
    }
    expect(terminal.kinds().slice(5)).toEqual(Array.from({ length: 5 }, () => 'call'))
    await terminal.clock.pass(200)
    expect(terminal.kinds().at(-1)).toBe('here')
  })
})

describe('REMOTE-31 the client says that it leaves', () => {
  it('when the monitor is closed, once all is answered', async () => {
    const { terminal, light } = await lit()
    // The line is slow.
    terminal.isRetroTerm = false
    const answer = light.get()
    const closed = light.close()
    await settle()
    expect(terminal.kinds()).not.toContain('bye')
    terminal.say({ id: 1, result: FAKE_STATE })
    expect(await answer).toEqual(FAKE_STATE)
    await closed
    await settle()
    expect(terminal.kinds().slice(-2)).toEqual(['call', 'bye'])
    await terminal.clock.pass(20_000)
    expect(terminal.kinds().at(-1)).toBe('bye')
    // It was the program's own wish, so there is nothing to tell it.
    expect(terminal.seen).toEqual([true])
  })

  it('when it follows no longer, also before the player has answered; what is typed still comes', async () => {
    const terminal = new PlayerTerminal()
    terminal.says = 'nothing'
    const following = terminal.follow()
    await terminal.clock.pass(100)
    await following.close()
    await settle()
    expect(terminal.kinds()).toEqual(['hello', 'open', 'bye'])
    // An answer that was on its way.
    terminal.say({ id: 'open', result: { protocol: 2, ...FAKE_STATE } })
    terminal.type('w')
    await terminal.clock.pass(3_000)
    expect(terminal.kinds()).toHaveLength(3)
    expect([terminal.seen, terminal.typed]).toEqual([[], 'w'])
  })

  it('when the program ends', async () => {
    const { terminal } = await lit()
    expect(terminal.clock.exits.size).toBe(1)
    for (const run of terminal.clock.exits) run()
    await settle()
    expect(terminal.heard.at(-1)).toEqual({ kind: 'bye', secret: secretIn(terminal) })
  })

  it('and leaves the end of the program alone afterwards', async () => {
    const { terminal, following } = await lit()
    await following.close()
    expect(terminal.clock.exits.size).toBe(0)
  })
})

describe('REMOTE-33 back after a pause', () => {
  it('with `end:gone` it begins again, and the listener gets another monitor', async () => {
    const { terminal, light } = await lit()
    const before = secretIn(terminal)
    terminal.end('gone')
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true, false, true])
    expect(terminal.light).not.toBe(light)
    expect([light.isOpen, terminal.light?.isOpen]).toEqual([false, true])
    terminal.light?.tell('release')
    await settle()
    // The key is still the same, the secret is another one, and the calls are counted anew.
    expect(secretIn(terminal)).not.toBe(before)
    expect(terminal.heard.at(-1)).toMatchObject({ kind: 'call', secret: secretIn(terminal), number: 1 })
  })

  it('asks a few times when the terminal is too busy to say hi, and then no more', async () => {
    const { terminal } = await lit()
    terminal.isBusy = true
    terminal.end('gone')
    await terminal.clock.pass(3_200)
    expect(terminal.kinds().filter((kind) => kind === 'hello')).toHaveLength(4)
    terminal.isBusy = false
    await terminal.clock.pass(1_500)
    expect(terminal.seen).toEqual([true, false, true])

    terminal.isBusy = true
    terminal.end('gone')
    await terminal.clock.pass(60_000)
    expect(terminal.kinds().filter((kind) => kind === 'hello')).toHaveLength(5 + 5)
    expect(terminal.seen).toEqual([true, false, true, false])
  })

  it('does not begin again when the program has closed the monitor meanwhile', async () => {
    const { terminal, light } = await lit()
    terminal.isRetroTerm = false
    light.get().catch(() => undefined)
    const closed = light.close()
    terminal.end('gone')
    await closed
    await terminal.clock.pass(5_000)
    expect(terminal.kinds().filter((kind) => kind === 'hello')).toHaveLength(1)
    expect(terminal.seen).toEqual([true])
  })
})

describe('REMOTE-50 followMonitor in a channel of Retro-Term', () => {
  const apis: LiveApi[] = []
  const live = (): LiveApi => {
    const api = new LiveApi()
    apis.push(api)
    return api
  }
  afterEach(() => { for (const api of apis.splice(0)) api.stop() })

  it('takes the socket and writes nothing to the terminal', async () => {
    const terminal = new PlayerTerminal()
    const following = terminal.follow({ env: live().shell().env })
    await vi.waitFor(() => { expect(terminal.seen).toEqual([true]) })
    expect(await terminal.light?.set({ phosphor: 'green' })).toBeNull()
    expect(terminal.light?.state).toMatchObject(FAKE_STATE)
    terminal.type('\x1b')
    await settle()
    expect(terminal.typed).toBe('\x1b')
    await following.close()
    expect(terminal.written).toBe('')
    expect(terminal.seen).toEqual([true])
  })

  it('looks for the socket again after the monitor has hung up', async () => {
    const api = live()
    const terminal = new PlayerTerminal()
    const following = terminal.follow({ env: api.shell().env })
    await vi.waitFor(() => { expect(terminal.seen).toEqual([true]) })
    api.service.rest('one', true)
    await vi.waitFor(() => { expect(terminal.seen).toEqual([true, false]) })
    await terminal.clock.pass(2_000)
    api.service.rest('one', false)
    await vi.waitFor(async () => {
      await terminal.clock.pass(500)
      expect(terminal.seen).toEqual([true, false, true])
    })
    await following.close()
    expect(terminal.written).toBe('')
  })

  it('asks the terminal when the socket leads nowhere, as in a container', async () => {
    const terminal = new PlayerTerminal()
    terminal.follow({ env: { RETRO_TERM_SOCKET: '/nowhere/socket', RETRO_TERM_TOKEN: 'any' } })
    await vi.waitFor(async () => {
      await terminal.clock.pass(50)
      expect(terminal.seen).toEqual([true])
    })
    expect(terminal.kinds().slice(0, 2)).toEqual(['hello', 'open'])
  })

  it('connect writes not a byte to the terminal, there or elsewhere', async () => {
    const write = vi.spyOn(process.stdout, 'write')
    onTestFinished(() => { write.mockRestore() })
    // Not in tmux either: whoever wants marks there calls markPart.
    for (const env of [{}, { TERM: 'tmux-256color' }, { TMUX: '/nowhere/default,1,0', TMUX_PANE: '%0' }]) {
      const monitor = await connect({ env: { ...live().shell().env, ...env } })
      await monitor.set({ phosphor: 'green' })
      await monitor.close()
    }
    expect(await problem(connect({ env: {} }))).toBe('OUTSIDE')
    expect(write).not.toHaveBeenCalled()
  })
})
