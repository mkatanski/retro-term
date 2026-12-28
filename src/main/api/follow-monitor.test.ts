import { PassThrough } from 'node:stream'
import { API_LIMITS, encodeEnd, encodeHi, encodeSay, parseStreamMessage, STREAM_VERSION, type EndReason, type StreamMessage } from '@shared/api'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { connect, followMonitor, type FollowOptions, type Following, type Monitor } from '../../../sdk/retro-term.mjs'
import { FAKE_STATE } from './fake-page'
import { LiveApi } from './live-api'

/** The clock and the end of the program, which only a test brings along. */
interface System {
  now(): number
  after(milliseconds: number, run: () => void): () => void
  onExit(stdout: unknown, run: () => void): () => void
}
type Follow = (options: FollowOptions, listener: (monitor: Monitor | undefined) => void, system: System) => Following
const follow = followMonitor as Follow

class Clock implements System {
  #time = 0
  #timers: { readonly at: number; readonly run: () => void }[] = []
  readonly exits = new Set<() => void>()

  now(): number {
    return this.#time
  }

  after(milliseconds: number, run: () => void): () => void {
    const timer = { at: this.#time + milliseconds, run }
    this.#timers.push(timer)
    return () => { this.#timers = this.#timers.filter((one) => one !== timer) }
  }

  onExit(_stdout: unknown, run: () => void): () => void {
    this.exits.add(run)
    return () => { this.exits.delete(run) }
  }

  /** In steps, so that what the streams carry arrives in between. */
  async pass(milliseconds: number): Promise<void> {
    const end = this.#time + milliseconds
    while (this.#time < end) {
      this.#time = Math.min(end, this.#time + 50)
      for (const timer of this.#timers.filter(({ at }) => at <= this.#time).sort((one, other) => one.at - other.at)) {
        this.#timers = this.#timers.filter((one) => one !== timer)
        timer.run()
      }
      await settle()
    }
  }
}

const settle = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve) })
const DA_ANSWER = '\x1b[?62;22c'
const secretOf = (number: number): string => String(number).padStart(32, '0')

interface Call { readonly id?: number; readonly method: string; readonly params?: unknown }

/** The terminal of a player, as far as the client can tell. It speaks with the words of src/shared/api/stream.ts. */
class PlayerTerminal {
  readonly clock = new Clock()
  readonly stdin = Object.assign(new PassThrough(), { isTTY: true, isRaw: true })
  readonly stdout = Object.assign(new PassThrough(), { isTTY: true })
  /** All that was written, as it is. */
  written = ''
  readonly heard: StreamMessage[] = []
  readonly calls: Call[] = []
  /** What the listener got: true for a monitor. */
  readonly seen: boolean[] = []
  light: Monitor | undefined
  typed = ''
  hellos = 0
  isRetroTerm = true
  /** It answers no hello, as when it has had too many. */
  isBusy = false
  /** `open` is answered; else the player has not said anything yet. */
  says: 'yes' | 'nothing' = 'yes'
  #unread = ''

  constructor() {
    this.stdout.on('data', (piece: Buffer) => {
      this.written += piece.toString('latin1')
      this.#unread += piece.toString('latin1')
      this.#read()
    })
  }

  follow(options: FollowOptions = {}): Following {
    const following = follow({ name: 'harbour', env: {}, stdin: this.stdin, stdout: this.stdout, ...options }, (monitor) => {
      this.seen.push(monitor !== undefined)
      this.light = monitor
    }, this.clock)
    following.input.on('data', (keys: Buffer) => { this.typed += keys.toString() })
    return following
  }

  type(text: string): void {
    this.stdin.write(text)
  }

  end(reason: EndReason): void {
    this.type(encodeEnd(reason))
  }

  say(message: object): void {
    this.type(encodeSay(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`))
  }

  kinds(): string[] {
    return this.heard.map(({ kind }) => kind)
  }

  #read(): void {
    for (;;) {
      const [start, end] = [this.#unread.indexOf('\x1b]1979;'), this.#unread.indexOf('\x1b\\')]
      const question = this.#unread.indexOf('\x1b[c')
      if (question !== -1 && (start === -1 || question < start)) {
        this.#unread = this.#unread.slice(question + 3)
        this.type(DA_ANSWER)
      } else if (start !== -1 && end > start) {
        const message = parseStreamMessage(this.#unread.slice(start + 7, end))
        this.#unread = this.#unread.slice(end + 2)
        if (message === null) throw new Error('The terminal does not understand the client')
        this.heard.push(message)
        if (this.isRetroTerm) this.#answer(message)
      } else return
    }
  }

  #answer(message: StreamMessage): void {
    if (message.kind === 'hello') {
      if (this.isBusy) return
      this.hellos += 1
      this.type(encodeHi(secretOf(this.hellos)))
    } else if (message.kind === 'open') {
      if (this.says === 'yes') this.say({ id: 'open', result: { protocol: 1, ...FAKE_STATE } })
    } else if (message.kind === 'call') {
      const call = JSON.parse(message.text) as Call
      this.calls.push(call)
      if (call.id !== undefined) this.say({ id: call.id, result: null })
    }
  }
}

/** Has the monitor already. */
async function lit(): Promise<{ readonly terminal: PlayerTerminal; readonly following: Following; readonly light: Monitor }> {
  const terminal = new PlayerTerminal()
  const following = terminal.follow()
  await terminal.clock.pass(100)
  const { light } = terminal
  if (light === undefined) throw new Error('There is no monitor')
  return { terminal, following, light }
}

const problem = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => null, (error: unknown) => (error as { code: unknown }).code)

describe('REMOTE-50 followMonitor through the terminal', () => {
  it('asks, opens with the secret, and hands on a monitor that knows how things are', async () => {
    const { terminal, light } = await lit()
    expect(terminal.written.startsWith('\x1b]1979;hello;1\x1b\\\x1b[c')).toBe(true)
    expect(terminal.heard[0]).toEqual({ kind: 'hello', version: STREAM_VERSION })
    const [, opening] = terminal.heard
    expect(opening).toMatchObject({ kind: 'open', secret: secretOf(1) })
    expect(JSON.parse(opening?.kind === 'open' ? opening.text : '')).toEqual({ name: 'harbour', protocol: 1, tmux: false })
    expect(terminal.seen).toEqual([true])
    expect([light.protocol, light.isOpen]).toEqual([1, true])
    expect(light.state).toMatchObject(FAKE_STATE)
    // Neither `hi` nor the answer to `CSI c` was typed by anybody.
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
    const between = terminal.written.replaceAll('\x1b]', '').replaceAll('\x1b\\', '').replaceAll('\x1b[c', '')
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

  it('takes the answer to `CSI c` for a no when it comes first, asks nothing else, and keeps it from the player', async () => {
    const terminal = new PlayerTerminal()
    terminal.isRetroTerm = false
    terminal.follow()
    await terminal.clock.pass(20_000)
    expect(terminal.kinds()).toEqual(['hello'])
    expect(terminal.seen).toEqual([])
    terminal.type('\x1b')
    await settle()
    expect(terminal.typed).toBe('\x1b')
  })

  it('gives up after five seconds without any answer', async () => {
    const terminal = new PlayerTerminal()
    terminal.stdout.removeAllListeners('data')
    terminal.stdout.on('data', (piece: Buffer) => { terminal.written += piece.toString() })
    terminal.follow()
    await terminal.clock.pass(5_100)
    terminal.type(encodeHi(secretOf(1)))
    await terminal.clock.pass(100)
    expect(terminal.written).toBe('\x1b]1979;hello;1\x1b\\\x1b[c')
    expect(terminal.typed).toBe('')
  })

  it('drops a hi that it has not asked for', async () => {
    const { terminal } = await lit()
    terminal.type(encodeHi(secretOf(77)))
    await terminal.clock.pass(2_000)
    expect(terminal.kinds().filter((kind) => kind === 'open')).toHaveLength(1)
    expect(terminal.heard.at(-1)).toEqual({ kind: 'here', secret: secretOf(1) })
  })

  it('stays text without a terminal, in tmux and in screen', async () => {
    const cases: { readonly env?: FollowOptions['env']; readonly stdin?: boolean; readonly stdout?: boolean }[] = [
      { env: { TMUX: '/tmp/tmux-501/default,1,0' } }, { env: { TERM: 'tmux-256color' } }, { env: { TERM: 'screen.xterm' } }, { stdin: false }, { stdout: false },
    ]
    for (const { env = {}, stdin = true, stdout = true } of cases) {
      const terminal = new PlayerTerminal()
      terminal.stdin.isTTY = stdin
      terminal.stdout.isTTY = stdout
      terminal.follow({ env })
      terminal.type(`w\x1b${encodeEnd('off')}`)
      await terminal.clock.pass(6_000)
      expect(terminal.written).toBe('')
      expect(terminal.seen).toEqual([])
      // Not looked at, and so not kept waiting either.
      expect(terminal.typed).toBe(`w\x1b${encodeEnd('off')}`)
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
    terminal.say({ id: 'open', result: { protocol: 1, ...FAKE_STATE } })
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
    expect(terminal.heard.at(-1)).toEqual({ kind: 'bye', secret: secretOf(1) })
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
    terminal.end('gone')
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true, false, true])
    expect(terminal.light).not.toBe(light)
    expect([light.isOpen, terminal.light?.isOpen]).toEqual([false, true])
    terminal.light?.tell('release')
    await settle()
    expect(terminal.heard.at(-1)).toMatchObject({ kind: 'call', secret: secretOf(2) })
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
    const monitor = await connect({ env: live().shell().env })
    await monitor.close()
    expect(await problem(connect({ env: {} }))).toBe('OUTSIDE')
    expect(write).not.toHaveBeenCalled()
  })
})
