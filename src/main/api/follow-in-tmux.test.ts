import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { API_PROTOCOL, encodeEnd, encodeHi, encodeSay, isMarks, isStreamSecret, MARK, type StreamMessage, type Typed } from '@shared/api'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import * as sdk from '../../../sdk/retro-term.mjs'
import type { Following, Monitor } from '../../../sdk/retro-term.mjs'
import { isProcessAlive } from '../pty/node-pty-spawn'
import { FAKE_STATE } from './fake-page'
import { FakeTmux, unwrap } from './fake-tmux'
import { HandWatch } from './hand-watch'
import { LiveApi } from './live-api'
import { LiveTerminal, LiveTmux, TMUX, type LiveTmuxOptions } from './live-tmux'
import { digest, follow, givenOf, PlayerTerminal, settle } from './player-terminal'

const ON = 'set-option -p -t %7 allow-passthrough on'
const UNSET = 'set-option -pu -t %7 allow-passthrough'

/** A program that has the monitor already. */
async function lit(tmux = new FakeTmux()): Promise<{ readonly terminal: PlayerTerminal; readonly tmux: FakeTmux; readonly following: Following; readonly light: Monitor }> {
  const terminal = new PlayerTerminal(tmux)
  const following = terminal.follow()
  await terminal.clock.pass(100)
  terminal.type('a')
  await terminal.clock.pass(100)
  const { light } = terminal
  if (light === undefined) throw new Error('There is no monitor')
  return { terminal, tmux, following, light }
}

const only = <Kind extends StreamMessage['kind']>(terminal: PlayerTerminal, kind: Kind): Extract<StreamMessage, { kind: Kind }>[] =>
  terminal.heard.filter((message): message is Extract<StreamMessage, { kind: Kind }> => message.kind === kind)

describe('REMOTE-40 tmux around the program', () => {
  it('needs no configuration: hello, open and calls are wrapped, and tmux is told to let them through', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    const following = terminal.follow()
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true])
    expect(tmux.orders).toEqual([ON])
    const [first] = unwrap(terminal.written)
    expect(first).toBe(`\x1b]1979;hello;1;${terminal.seal};tmux\x1b\\`)
    // tmux itself would answer this one.
    expect(terminal.written).not.toContain('\x1b[c')
    expect(await terminal.light?.set({ phosphor: 'green' })).toBeNull()
    const [open] = only(terminal, 'open')
    const { name, protocol, part } = JSON.parse(open?.text ?? '') as { readonly name: string; readonly protocol: number; readonly part: { readonly marks: string } }
    expect([name, protocol, part]).toEqual(['harbour', API_PROTOCOL, { marks: part.marks, cols: 40, rows: 10 }])
    expect([isMarks(part.marks), isStreamSecret(open?.key)]).toEqual([true, true])
    expect(open?.secret).toBe(digest(`${open?.key ?? ''}${givenOf(1)}`))
    await following.close()
    expect(terminal.heard.at(-1)?.kind).toBe('bye')
    expect([tmux.orders, tmux.own]).toEqual([[ON, UNSET], ''])
    expect(terminal.clock.ends.size).toBe(0)
  })

  it.each([
    ['was off for this pane by its own word', { own: 'off' }, [ON, 'set-option -p -t %7 allow-passthrough off']],
    ['is on for all', { global: 'on' }, []], ['is `all` for all', { global: 'all' }, []], ['is `all` for this pane', { own: 'all' }, []],
    ['is not known before tmux 3.3, which lets everything through', { knowsPassthrough: false }, []],
  ] as const)('touches nothing that needs no change, and leaves the option as it was, when it %s', async (_, given, orders) => {
    const { terminal, tmux, following } = await lit(Object.assign(new FakeTmux(), given))
    const own = 'own' in given ? given.own : ''
    await following.close()
    expect([tmux.orders, tmux.own]).toEqual([orders, own])
    expect(terminal.seen).toEqual([true])
  })

  it.each(['refused', 'off'] as const)('puts it back when the answer is `%s`', async (reason) => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    terminal.says = 'nothing'
    terminal.follow()
    await terminal.clock.pass(100)
    expect(tmux.own).toBe('on')
    terminal.end(reason)
    await terminal.clock.pass(200)
    expect([tmux.own, terminal.clock.ends.size]).toEqual(['', 0])
    await terminal.clock.pass(20_000)
    expect([terminal.count('hello'), terminal.seen]).toEqual([1, []])
  })

  it('says bye and puts it back at the end of the program, before that is over', async () => {
    const { terminal, tmux } = await lit()
    expect(terminal.clock.ends.size).toBeGreaterThan(0)
    terminal.clock.end()
    expect(tmux.own).toBe('')
    await settle()
    expect(terminal.written).toContain(`bye;${only(terminal, 'open')[0]?.secret ?? ''}`)
  })

  it.each(['the program ends', 'close()'] as const)('with %s it is put back only when tmux has read the last word, for it lets nothing through after that', async (how) => {
    const { terminal, tmux, following } = await lit()
    tmux.readsLate = 3
    const before = terminal.written.length
    if (how === 'close()') await following.close()
    else terminal.clock.end()
    await settle()
    expect([tmux.readsLate, tmux.own, tmux.left]).toEqual([0, '', []])
    const written = terminal.written.slice(before)
    // A mode that only tmux knows of says that it has read all before it. Then it is off again, and the cursor where it was.
    // The word is said more than once, since tmux lets nothing through while it has to draw the pane anew.
    const parts = written.split('\x1b7\x1b[?6h\x1b[?6l\x1b8')
    expect(parts.map((part) => part.includes('bye;'))).toEqual([true, true, false, false])
  })

  it('says bye until that has cost tmux the same twice, but not for ever', async () => {
    const byes = async (sent: number[]): Promise<number> => {
      const { terminal, tmux } = await lit()
      tmux.sent = sent
      const before = terminal.written.length
      terminal.clock.end()
      await settle()
      expect([tmux.own, tmux.left]).toEqual(['', []])
      return terminal.written.slice(before).split('1979;bye;').length - 1
    }
    // Once in front of the first number, and once in front of each of the others.
    expect(await byes([1_000, 1_177, 1_351])).toBe(3)
    // Two are dropped, then the pane is drawn, and that may have been without it.
    expect(await byes([1_000, 1_007, 1_007, 1_442, 1_616, 1_790])).toBe(6)
    expect(await byes(Array.from({ length: 2_000 }, () => 1_000))).toBeLessThan(210)
  })

  it('on the side of the player, where nobody can be asked, it says bye again after a moment', async () => {
    const { terminal } = await lit(new FakeTmux('there'))
    const before = terminal.clock.now()
    terminal.clock.end()
    await settle()
    expect([terminal.count('bye'), terminal.clock.now() - before]).toEqual([2, 50])
  })

  it('leaves it to a tmux that takes too long, and does not wait for that', async () => {
    const { terminal, tmux } = await lit()
    tmux.isStuck = true
    const before = terminal.clock.now()
    terminal.clock.end()
    expect(tmux.left).toEqual([UNSET])
    expect(terminal.clock.now() - before).toBeLessThan(3_100)
  })

  it('leaves nothing behind when it is closed while tmux is still being asked', async () => {
    for (const steps of [0, 1, 2, 3, 4, 5]) {
      const tmux = new FakeTmux()
      const terminal = new PlayerTerminal(tmux)
      const following = terminal.follow()
      for (let step = 0; step < steps; step += 1) await settle()
      await following.close()
      await terminal.clock.pass(5_000)
      expect([tmux.own, terminal.clock.ends.size], `after ${steps} steps`).toEqual(['', 0])
    }
  })

  it('goes on without a tmux on the PATH, once somebody has typed something', async () => {
    const tmux = Object.assign(new FakeTmux(), { isInstalled: false, global: 'on' })
    const terminal = new PlayerTerminal(tmux)
    terminal.follow()
    await terminal.clock.pass(3_000)
    expect(terminal.written).toBe('')
    terminal.type('\r')
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true])
  })

  it('asks for no other pane when it does not know its own', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    terminal.follow({ env: { ...tmux.env, TMUX_PANE: undefined } })
    terminal.type('a')
    await terminal.clock.pass(100)
    expect(tmux.orders).toEqual([])
    expect(unwrap(terminal.written)).toHaveLength(1)
  })
})

describe('REMOTE-41 tmux on the side of the player', () => {
  it('says nothing before somebody types into the program, and then asks', async () => {
    const terminal = new PlayerTerminal(new FakeTmux('there'))
    terminal.follow()
    await terminal.clock.pass(5_000)
    expect(terminal.written).toBe('')
    terminal.type('\r')
    await terminal.clock.pass(100)
    expect(only(terminal, 'hello')).toMatchObject([{ isTmux: true }])
    expect([terminal.seen, terminal.typed]).toEqual([[true], '\r'])
  })

  it.each([
    ['letters', 'q', true], ['Polish letters', 'żół', true], ['Tab', '\t', true], ['Backspace', '\x7f', true], ['an arrow', '\x1b[A', true], ['another arrow', '\x1bOD', true],
    ['the focus that goes', '\x1b[O', false], ['the focus that comes', '\x1b[I', false], ['the mouse', '\x1b[<35;10;5M', false], ['the old mouse', '\x1b[M !!', false],
    ['where the cursor is', '\x1b[24;80R', false], ['a colour', '\x1b]11;rgb:1111/2222/3333\x1b\\', false], ['Ctrl+B', '\x02', false], ['Esc', '\x1b', false],
  ])('%s: whether somebody has typed that here', async (_, keys, isTyped) => {
    const terminal = new PlayerTerminal(new FakeTmux('there'))
    terminal.follow()
    terminal.type(keys)
    await terminal.clock.pass(200)
    expect([terminal.count('hello'), terminal.typed]).toEqual([isTyped ? 1 : 0, keys])
  })

  it.each([
    ['a letter, and tmux does not know which pane is active in the one around it', 'k', true, false, 1],
    ['a letter, and tmux takes too long to say anything', 'k', false, true, 1],
    ['what may be an order to the tmux around it', '\x02', true, false, 0],
  ] as const)('REMOTE-45 what is typed while tmux is still being asked counts as well, for nobody types it twice: %s', async (_, keys, isInTwo, isTooSlow, hellos) => {
    const terminal = new PlayerTerminal(Object.assign(new FakeTmux(), isInTwo ? { client: 'tmux-256color', around: 'open' } : {}))
    const { clock } = terminal
    const ask = clock.tmux.bind(clock)
    let answer = (): void => undefined
    const answered = new Promise<void>((resolve) => { answer = resolve })
    let asked = 0
    clock.tmux = async (args) => {
      asked += 1
      const isFirst = asked === 1
      await answered
      if (isFirst && isTooSlow) throw new Error('It has taken too long')
      return ask(args)
    }
    terminal.follow()
    await clock.pass(50)
    expect(asked).toBe(1)
    terminal.type(keys)
    await clock.pass(400)
    expect(terminal.count('hello')).toBe(0)
    answer()
    await clock.pass(200)
    expect([terminal.count('hello'), terminal.typed]).toEqual([hellos, keys])
  })

  it('stays text without `allow-passthrough` there: five times at most, each with a key, and then never again', async () => {
    const terminal = new PlayerTerminal(Object.assign(new FakeTmux('there'), { around: 'closed' }))
    terminal.follow()
    for (let second = 0; second < 30; second += 1) {
      terminal.type('w')
      await terminal.clock.pass(1_000)
    }
    expect(terminal.written.match(/hello/g)).toHaveLength(5)
    expect([terminal.seen, terminal.typed]).toEqual([[], 'w'.repeat(30)])
    expect(terminal.clock.ends.size).toBe(0)
  })

  it('does not wait for keys that nobody reads, so that a program that only prints can end', async () => {
    const tmux = new FakeTmux('there')
    const terminal = new PlayerTerminal(tmux)
    const { input } = terminal.follow()
    input.removeAllListeners('data')
    input.pause()
    await terminal.clock.pass(1_000)
    expect(terminal.stdin.listenerCount('data')).toBe(0)
  })
})

describe('REMOTE-43 the answer goes to the pane that is active', () => {
  it('asks nothing while another one is, and when somebody types into this one', async () => {
    const tmux = Object.assign(new FakeTmux(), { isActive: false })
    const terminal = new PlayerTerminal(tmux)
    terminal.follow()
    await terminal.clock.pass(10_000)
    expect([terminal.written, tmux.orders]).toEqual(['', []])
    tmux.isActive = true
    terminal.type('a')
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true])
  })

  it('believes tmux also about a key that has come while it was being asked', async () => {
    const terminal = new PlayerTerminal(Object.assign(new FakeTmux(), { isActive: false }))
    terminal.follow()
    terminal.type('k')
    await terminal.clock.pass(300)
    expect([terminal.count('hello'), terminal.typed]).toEqual([0, 'k'])
  })

  it('believes tmux when keys come although another pane is active, as when all panes are typed into', async () => {
    const terminal = new PlayerTerminal(Object.assign(new FakeTmux(), { isActive: false }))
    terminal.follow()
    terminal.type('a')
    await terminal.clock.pass(1_000)
    expect(terminal.written).toBe('')
  })

  it('looks again before each try', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    terminal.isBusy = true
    terminal.follow()
    await terminal.clock.pass(100)
    tmux.isActive = false
    await terminal.clock.pass(10_000)
    expect(terminal.count('hello')).toBe(1)
    Object.assign(tmux, { isActive: true })
    terminal.isBusy = false
    terminal.type('a')
    await terminal.clock.pass(100)
    expect([terminal.count('hello'), terminal.seen]).toEqual([2, [true]])
  })

  it('takes nothing that was meant for another program, and shows nobody a key before it is asked for', async () => {
    const terminal = new PlayerTerminal(new FakeTmux())
    terminal.isRetroTerm = false
    terminal.follow()
    await terminal.clock.pass(100)
    const [hello] = only(terminal, 'hello')
    const tag = hello?.seal.slice(0, 8) ?? ''
    terminal.type(encodeHi('00000000', givenOf(1)))
    await terminal.clock.pass(100)
    expect(terminal.kinds()).toEqual(['hello'])
    terminal.type(encodeHi(tag, givenOf(1)))
    await terminal.clock.pass(100)
    const [open] = only(terminal, 'open')
    expect(digest(open?.key ?? '')).toBe(hello?.seal)
    const answer = JSON.stringify({ jsonrpc: '2.0', id: 'open', result: { protocol: API_PROTOCOL, ...FAKE_STATE } })
    terminal.type(encodeSay('00000000', '0a1b2c3d', answer) + encodeEnd('00000000', 'off') + encodeSay(tag, 'nothing', answer))
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([])
    terminal.type(encodeSay(tag, '0a1b2c3d', answer))
    await terminal.clock.pass(100)
    expect([terminal.seen, terminal.typed]).toEqual([[true], ''])
  })

  it('says at once that somebody types here, also while the question waits, but not with every key', async () => {
    const terminal = new PlayerTerminal(new FakeTmux())
    terminal.says = 'nothing'
    terminal.follow()
    await terminal.clock.pass(100)
    terminal.type('a')
    await settle()
    await settle()
    expect(terminal.heard.at(-1)).toMatchObject({ kind: 'here', number: 0, typed: { keys: 1, orders: 0 } })
    terminal.say({ id: 'open', result: { protocol: API_PROTOCOL, ...FAKE_STATE } })
    await terminal.clock.pass(1_000)
    const before = only(terminal, 'here').length
    terminal.light?.tell('release')
    for (let count = 0; count < 20; count += 1) {
      terminal.type('a')
      await terminal.clock.pass(50)
    }
    await terminal.clock.pass(150)
    const said = only(terminal, 'here').slice(before)
    expect(said.length).toBeGreaterThan(3)
    expect(said.length).toBeLessThan(9)
    // The first one and the twenty: each is counted once.
    expect(said.at(-1)?.typed?.keys).toBe(21)
    expect(said.every(({ number }) => number > 0)).toBe(true)
    await terminal.clock.pass(3_000)
    expect(terminal.heard.at(-1)).toMatchObject({ kind: 'here', typed: { keys: 21, orders: 0 } })
  })

  it.each([['in tmux', () => new PlayerTerminal(new FakeTmux())], ['without it', () => new PlayerTerminal()]])('%s it answers `waiting` at once with its receipt, from `open` on, each time, and the program hears nothing of it', async (_, make) => {
    const terminal = make()
    terminal.says = 'nothing'
    terminal.follow()
    await terminal.clock.pass(300)
    const receipts = (): (string | null | undefined)[] => only(terminal, 'here').map(({ typed }) => typed?.receipt)
    const wait = async (): Promise<void> => {
      terminal.say({ method: 'waiting' })
      for (let turn = 0; turn < 4; turn += 1) await settle()
    }
    for (let count = 0; count < 5; count += 1) await wait()
    expect(receipts()).toEqual(terminal.receipts)
    terminal.say({ id: 'open', result: { protocol: API_PROTOCOL, ...FAKE_STATE } })
    await terminal.clock.pass(100)
    const heard = vi.fn()
    ;(terminal.light as unknown as { on(event: string, listener: () => void): void }).on('waiting', heard)
    const before = receipts().length
    for (let count = 0; count < 5; count += 1) await wait()
    expect(receipts().slice(before)).toEqual(terminal.receipts.slice(-5))
    expect([heard.mock.calls.length, terminal.light?.isOpen, terminal.seen, terminal.count('open')]).toEqual([0, true, [true], 1])
    // Not once it is over.
    terminal.end('off')
    await terminal.clock.pass(100)
    const { written } = terminal
    await wait()
    expect(terminal.written).toBe(written)
  })

  it('gives back the last receipt within a second, also while it is busy with calls, and once for all that came meanwhile', async () => {
    const { terminal, light } = await lit()
    const told = (): (string | null | undefined)[] => only(terminal, 'here').map(({ typed }) => typed?.receipt)
    await terminal.clock.pass(1_100)
    expect(told().at(-1)).toBe(terminal.receipts.at(-1))
    const before = told().length
    for (let count = 0; count < 40; count += 1) {
      light.tell('release')
      if (count >= 5 && count < 9) terminal.say({ method: 'shown', params: { shown: true } })
      await terminal.clock.pass(100)
      // The first of them came with the sixth call.
      if (count === 13) expect(told()).toHaveLength(before)
      if (count === 15) expect(told().slice(before)).toEqual([terminal.receipts.at(-1)])
    }
    expect(told()).toHaveLength(before + 1)
    // In a new conversation there is none yet.
    terminal.says = 'nothing'
    terminal.end('gone')
    await terminal.clock.pass(100)
    terminal.type('a')
    await terminal.clock.pass(100)
    expect(terminal.heard.at(-1)).toMatchObject({ kind: 'here', typed: { keys: 1, orders: 0, receipt: null } })
  })

  /** By how much the totals of `here` have grown with these pieces. */
  async function counted(tmux: FakeTmux, pieces: readonly string[]): Promise<readonly [keys: number, orders: number]> {
    const { terminal } = await lit(tmux)
    await terminal.clock.pass(1_000)
    const total = (): Typed => only(terminal, 'here').at(-1)?.typed ?? { keys: -1, orders: -1, receipt: null }
    const before = total()
    for (const piece of pieces) {
      terminal.type(piece)
      await terminal.clock.pass(100)
    }
    await terminal.clock.pass(1_000)
    expect(terminal.typed).toBe(`a${pieces.join('')}`)
    return [total().keys - before.keys, total().orders - before.orders]
  }

  it.each([
    ['plain keys, one for each letter', ['w', '\x1b[A', '\r', 'żół🙂', '\t\x7f'], [9, 0]],
    ['an order that has come here all the same, and the key behind it, however late', ['\x02', 'o', 'w'], [1, 2]],
    ['the same in one piece', ['\x02ow'], [1, 2]],
    ['a lone Esc, once it has waited', ['\x1b', 'w', 'w'], [1, 2]],
    ['orders one behind the other', ['\x02', '\x02', 'n', 'w'], [1, 3]],
    ['Option with a letter, function keys and arrows with Ctrl', ['\x1bh', 'w', '\x1bOP', 'w', '\x1b[1;5C', 'w', 'w'], [1, 6]],
    ['what a terminal says by itself, which is nothing', ['\x1b[I', '\x1b[O', '\x1b[<35;3;3M', '\x1b[?62;22c', '\x1b]11;x\x07', 'w'], [1, 0]],
    ['what tmux itself answers to the program, which is nothing either', ['\x1b[24;80R', '\x1b[0n', '\x1b[8;24;80t', 'w'], [1, 0]],
    ['the same behind an order, which waits on for its key', ['\x02', '\x1b[I', 'w', 'w'], [1, 2]],
    ['press and release in one piece', ['\x1b[<0;3;3M\x1b[<0;3;3m', '\x1b[<64;3;3M', 'w'], [1, 3]],
    ['the right button, which opens a menu, and what is chosen there', ['\x1b[<2;3;3M', '\x1b[<2;3;3m', 'w', '\x1b[<2;3;3M', 'x', 'w'], [2, 4]],
    ['the mouse in its old form, as tmux tells it to programs that know no other', ['\x1b[M !!\x1b[M#!!', 'w', '\x1b[MC!!', '\x1b[M"!!', 'x', 'w'], [2, 4]],
  ] as const)('counts %s', async (_, pieces, wanted) => {
    expect(await counted(new FakeTmux(), pieces)).toEqual(wanted)
  })

  it('counts on for as long as the conversation lasts, so that a word that got lost costs nothing', async () => {
    const tmux = new FakeTmux()
    const { terminal } = await lit(tmux)
    terminal.type('bc')
    await terminal.clock.pass(300)
    expect(only(terminal, 'here').at(-1)?.typed).toMatchObject({ keys: 3, orders: 0 })
    tmux.loses = (text) => text.includes(';here;')
    terminal.type('\x02d')
    await terminal.clock.pass(300)
    tmux.loses = () => false
    await terminal.clock.pass(1_000)
    expect(only(terminal, 'here').at(-1)?.typed).toMatchObject({ keys: 3, orders: 2 })
    await terminal.clock.pass(1_000)
    expect(only(terminal, 'here').at(-1)?.typed).toMatchObject({ keys: 3, orders: 2 })
    // The next one begins at 0.
    terminal.end('gone')
    await terminal.clock.pass(1_200)
    expect(only(terminal, 'here').at(-1)?.typed).toMatchObject({ keys: 0, orders: 0 })
  })

  it('leaves the mouse out where no marks can be written, for nobody could say what it has hit', async () => {
    const tmux = Object.assign(new FakeTmux(), { isUtf8: false })
    expect(await counted(tmux, ['\x1b[<0;3;3M\x1b[<0;3;3m', 'w', '\x1b[M"!!', '\x02', '\x1b[<2;3;3M', 'w', 'w'])).toEqual([2, 2])
  })

  it('counts the same as the app in 1000 inputs by chance, cut between any two things that are typed', () => {
    const { TypedCount } = sdk as unknown as { readonly TypedCount: new () => { keys: number; orders: number; read(text: string, hasMarks: boolean): boolean } }
    // The brackets of a paste are for tmux, which passes them on only to those who want them.
    const paste = new TypedCount()
    paste.read('\x1b[200~two words\x1b[201~a', true)
    expect([paste.keys, paste.orders]).toEqual([10, 0])
    // Without what tmux answers to the program itself: to the app that looks like F3 with a modifier.
    const units = [
      'a', 'z', '7', 'ż', '🙂', '漢', '\r', '\t', '\x7f', '\x1b[A', '\x1bOD', '\x1b[I', '\x1b[O', '\x1b[?62;22c', '\x1b[>0;276;0c', '\x1b[?2026;2$y', '\x1b[?1u', '\x1b[=1;2c', '\x1b]11;rgb:0/0/0\x1b\\', '\x1b]11;x\x07',
      '\x1bP>|retro\x1b\\', '\x1b_Gi=1;OK\x1b\\', '\x02', '\x01', '\x08', '\n', '\x0c', '\x00', '\x85', '\x1b', '\x1bh', '\x1b\r', '\x1b1', '\x1b[1;3D', '\x1b[11~', '\x1bOP', '\x1b[5~', '\x1b[H', '\x1b[Z', '\x1b[98;5u',
      '\x1b[200~', '\x1b[201~', '\x1b[1 q', ...Array.from({ length: 100 }, (_, button) => [`\x1b[<${button};10;5M`, `\x1b[<${button};10;5m`]).flat(),
    ]
    let state = 7
    const next = (below: number): number => (state = (state * 48_271) % 2_147_483_647) % below
    for (let round = 0; round < 1_000; round += 1) {
      const chunks = ['']
      for (let count = next(40); count >= 0; count -= 1) {
        // The mouse has so many buttons that the rest would hardly ever come.
        const unit = units[next(2) === 0 ? next(43) : next(units.length)] ?? ''
        const last = chunks.at(-1) ?? ''
        // Behind an Esc alone something else would become part of it.
        if (next(3) === 0 || last.endsWith('\x1b')) chunks.push(unit)
        else chunks[chunks.length - 1] = last + unit
      }
      const [ours, hand] = [new TypedCount(), new HandWatch(() => 0)]
      const theirs = { keys: 0, orders: 0 }
      for (const chunk of chunks) {
        ours.read(chunk, true)
        for (const { kind } of hand.typed(chunk)) theirs[kind === 'key' ? 'keys' : 'orders'] += 1
      }
      expect({ keys: ours.keys, orders: ours.orders }, JSON.stringify(chunks)).toEqual(theirs)
    }
  })

  it.each([
    ['a sequence', ['\x1b[3', '1mred'], '\x1b[31mred'], ['a title', ['\x1b]0;ti', 'tle\x07'], '\x1b]0;title\x07'], ['a letter', [Buffer.from('ż').subarray(0, 1), Buffer.from('ż').subarray(1)], 'ż'],
  ] as const)('never says anything inside of %s that the program has only begun, and keeps the order', async (_, [begun, rest], whole) => {
    for (const isLit of [false, true]) {
      const terminal = new PlayerTerminal(new FakeTmux())
      if (!isLit) terminal.says = 'nothing'
      terminal.follow()
      await terminal.clock.pass(950)
      const before = terminal.written.length
      const heard = terminal.heard.length
      terminal.stdout.write(begun)
      // `open` or `here` of this second, and calls.
      for (let count = 0; count < 3; count += 1) terminal.light?.tell('osd.show', { label: `${count}` })
      await terminal.clock.pass(200)
      expect(terminal.heard).toHaveLength(heard)
      terminal.stdout.write(rest)
      await terminal.clock.pass(50)
      expect(terminal.written.slice(before)).toContain(whole)
      if (isLit) expect(terminal.calls.map(({ params }) => params)).toEqual([{ label: '0' }, { label: '1' }, { label: '2' }])
      else expect(terminal.count('open')).toBe(2)
    }
  })

  it('does not wait longer than 300 ms for the rest of a sequence', async () => {
    const { terminal, light } = await lit()
    terminal.stdout.write('\x1b[3')
    light.tell('osd.show', { label: 'late' })
    await terminal.clock.pass(250)
    expect(terminal.calls).toEqual([])
    await terminal.clock.pass(100)
    expect(terminal.calls).toMatchObject([{ method: 'osd.show' }])
  })

  it('leaves the output of the program alone once there is nothing more to say', async () => {
    const { terminal, following } = await lit()
    expect(Object.hasOwn(terminal.stdout, 'write')).toBe(true)
    await following.close()
    expect(Object.hasOwn(terminal.stdout, 'write')).toBe(false)
  })
})

describe('REMOTE-43 a stream that is not that of this program', () => {
  it('belongs to a player who may have sent the environment: only TERM is read of it', async () => {
    const api = new LiveApi()
    onTestFinished(() => { api.stop() })
    const tmux = new FakeTmux()
    // As if there were no tmux here, but one on the side of the player.
    const terminal = new PlayerTerminal(Object.assign(new FakeTmux('there'), { isInstalled: false }))
    terminal.clock.serve()
    terminal.follow({ env: { ...api.shell().env, ...tmux.env } })
    await terminal.clock.pass(3_000)
    expect([terminal.written, api.page.calls]).toEqual(['', []])
    terminal.type('a')
    await terminal.clock.pass(100)
    expect([terminal.seen, unwrap(terminal.written).length > 0, terminal.clock.asked]).toEqual([[true], true, []])
  })

  it('without an environment nothing is known of it, and that of this program does not count', async () => {
    const { TERM } = process.env
    process.env.TERM = 'tmux-256color'
    onTestFinished(() => { process.env.TERM = TERM })
    const terminal = new PlayerTerminal()
    terminal.clock.serve()
    follow({ name: 'harbour', stdin: terminal.stdin, stdout: terminal.stdout }, (monitor) => { terminal.seen.push(monitor !== undefined) }, terminal.clock)
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true])
  })
})

describe('REMOTE-44 what gets lost on the way, and who comes back', () => {
  it('a hello is said again', async () => {
    const tmux = new FakeTmux()
    let isLost = true
    tmux.loses = (text) => isLost && text.includes('hello')
    const terminal = new PlayerTerminal(tmux)
    terminal.follow()
    await terminal.clock.pass(1_000)
    expect(terminal.kinds()).toEqual([])
    isLost = false
    await terminal.clock.pass(700)
    expect(terminal.seen).toEqual([true])
  })

  it('five times without an answer, and five seconds after the last it is over', async () => {
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    terminal.isRetroTerm = false
    terminal.follow()
    await terminal.clock.pass(4 * 1_500 + 4_800)
    expect([terminal.kinds(), tmux.own]).toEqual([Array.from({ length: 5 }, () => 'hello'), 'on'])
    await terminal.clock.pass(1_000)
    expect(tmux.own).toBe('')
    terminal.type(encodeHi(only(terminal, 'hello')[0]?.seal.slice(0, 8) ?? '', givenOf(1)))
    await terminal.clock.pass(10_000)
    expect([terminal.kinds().length, terminal.seen]).toEqual([5, []])
  })

  it('a game that has had the monitor does not give up: with the next key it asks again', async () => {
    const { terminal } = await lit()
    terminal.isBusy = true
    terminal.end('gone')
    await terminal.clock.pass(20_000)
    expect(terminal.seen).toEqual([true, false])
    const asked = terminal.count('hello')
    expect(asked).toBe(6)
    terminal.isBusy = false
    await terminal.clock.pass(10_000)
    expect(terminal.count('hello')).toBe(asked)
    terminal.type('a')
    await terminal.clock.pass(200)
    expect([terminal.count('hello'), terminal.seen]).toEqual([asked + 1, [true, false, true]])
  })

  it('an open is said again each second until it is answered, always the same', async () => {
    const tmux = new FakeTmux()
    let lost = 2
    tmux.loses = (text) => text.includes(';open;') && (lost -= 1) >= 0
    const terminal = new PlayerTerminal(tmux)
    terminal.follow()
    await terminal.clock.pass(1_500)
    expect([terminal.kinds(), terminal.seen]).toEqual([['hello'], []])
    await terminal.clock.pass(1_000)
    expect(terminal.seen).toEqual([true])
    terminal.says = 'nothing'
    terminal.end('gone')
    await terminal.clock.pass(3_500)
    const opens = only(terminal, 'open').slice(1)
    expect(opens).toHaveLength(4)
    expect(new Set(opens.map((open) => JSON.stringify(open))).size).toBe(1)
    expect(terminal.count('here')).toBe(0)
  })

  it('an open that is said again may be answered with `gone`, and then it begins anew', async () => {
    const terminal = new PlayerTerminal(new FakeTmux())
    terminal.says = 'nothing'
    terminal.follow()
    await terminal.clock.pass(2_500)
    expect(terminal.count('open')).toBe(3)
    terminal.says = 'yes'
    terminal.end('gone')
    await terminal.clock.pass(100)
    expect([terminal.count('hello'), terminal.seen]).toEqual([2, [true]])
    expect(new Set(only(terminal, 'open').map(({ secret }) => secret)).size).toBe(2)
  })

  it('calls are counted, and `here` says how many there were', async () => {
    const { terminal, light } = await lit()
    for (let count = 0; count < 3; count += 1) light.tell('release')
    await terminal.clock.pass(1_200)
    expect(only(terminal, 'call').map(({ number }) => number)).toEqual([1, 2, 3])
    expect(only(terminal, 'here').at(-1)?.number).toBe(3)
  })

  it('`gone` is said to whoever is active, so hello comes at once; the listener gets another monitor, and the key stays', async () => {
    const { terminal, tmux, light } = await lit()
    // Nobody is asked again: it would only take time.
    tmux.isInstalled = false
    terminal.end('gone')
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true, false, true])
    expect([light.isOpen, terminal.light?.isOpen, tmux.own]).toEqual([false, true, 'on'])
    const opens = only(terminal, 'open')
    expect(new Set(opens.map(({ key }) => key)).size).toBe(1)
    expect(new Set(opens.map(({ secret }) => secret)).size).toBe(2)
    // No old mark can stand in for a new one.
    expect(new Set(opens.map(({ text }) => (JSON.parse(text) as { readonly part: { readonly marks: string } }).part.marks)).size).toBe(2)
  })

  it('when somebody types and nobody answers any more, the terminal with the light has gone, and it asks anew', async () => {
    const { terminal } = await lit()
    await terminal.clock.pass(9_000)
    terminal.type('a')
    await terminal.clock.pass(100)
    expect(terminal.calls.filter(({ method }) => method === 'monitor.get')).toEqual([])
    await terminal.clock.pass(2_000)
    terminal.type('a')
    await terminal.clock.pass(100)
    expect(terminal.calls.filter(({ method }) => method === 'monitor.get')).toHaveLength(1)
    await terminal.clock.pass(8_000)
    expect(terminal.seen).toEqual([true])

    terminal.isRetroTerm = false
    await terminal.clock.pass(10_000)
    expect(terminal.seen).toEqual([true])
    terminal.type('a')
    await terminal.clock.pass(4_800)
    expect(terminal.seen).toEqual([true])
    terminal.isRetroTerm = true
    await terminal.clock.pass(500)
    expect(terminal.seen).toEqual([true, false, true])
    expect(terminal.typed).toBe('aaaa')
  })

  it('outside of tmux none of this happens', async () => {
    const terminal = new PlayerTerminal()
    terminal.follow()
    await terminal.clock.pass(100)
    terminal.isRetroTerm = false
    await terminal.clock.pass(20_000)
    terminal.type('a')
    await terminal.clock.pass(20_000)
    expect([terminal.seen, terminal.calls]).toEqual([[true], []])
    expect(only(terminal, 'here').every(({ typed }) => typed?.keys === 0 && typed.orders === 0)).toBe(true)
    expect(terminal.written).not.toContain(MARK)
  })
})

describe('REMOTE-42 the new size of a pane, which tmux may lose while it draws anew', () => {
  const knows = (terminal: PlayerTerminal, cols: number): void => { expect(terminal.part).toMatchObject({ cols }) }

  it('is said a few times, and that is one call', async () => {
    const { terminal, tmux } = await lit()
    tmux.loses = () => true
    terminal.resize(30, 10)
    await terminal.clock.pass(100)
    knows(terminal, 40)
    tmux.loses = () => false
    await terminal.clock.pass(100)
    knows(terminal, 30)
    expect(new Set(only(terminal, 'call').map(({ number }) => number)).size).toBe(1)
    await terminal.clock.pass(3_000)
    expect(terminal.seen).toEqual([true])
    // Not for ever.
    const { length } = terminal.calls
    expect(length).toBeLessThan(20)
    await terminal.clock.pass(3_000)
    expect(terminal.calls).toHaveLength(length)
  })

  it('stands in front of what the program says meanwhile, so that nothing is missed', async () => {
    const { terminal, tmux, light } = await lit()
    tmux.loses = () => true
    terminal.resize(30, 10)
    await settle()
    tmux.loses = () => false
    light.tell('lamps.set', { fault: 1 })
    await settle()
    knows(terminal, 30)
    expect(terminal.calls.map(({ method }) => method)).toEqual(['part.set', 'lamps.set'])
    await terminal.clock.pass(3_000)
    expect(terminal.seen).toEqual([true])
  })

  it('a size that has changed again is said as it is now', async () => {
    const { terminal } = await lit()
    terminal.resize(30, 10)
    terminal.resize(20, 10)
    await terminal.clock.pass(3_000)
    knows(terminal, 20)
    expect(terminal.calls.at(-1)?.params).toMatchObject({ cols: 20 })
  })
})

describe('REMOTE-45 tmux in tmux', () => {
  it.each(['tmux-256color', 'screen-256color'])('wraps twice when its own terminal is %s, and waits for a key, since nobody knows which pane is active there', async (client) => {
    const tmux = Object.assign(new FakeTmux(), { client, around: 'open' })
    const terminal = new PlayerTerminal(tmux)
    const following = terminal.follow()
    await terminal.clock.pass(3_000)
    expect([terminal.written, tmux.orders]).toEqual(['', []])
    terminal.type('\r')
    await terminal.clock.pass(100)
    expect(terminal.seen).toEqual([true])
    expect(unwrap(unwrap(terminal.written)[0] ?? '')).toEqual([`\x1b]1979;hello;1;${terminal.seal};tmux\x1b\\`])
    await following.close()
    expect(tmux.orders).toEqual([ON, UNSET])
  })

  it('does not ask through screen, which would show what is meant for tmux', async () => {
    const tmux = Object.assign(new FakeTmux(), { client: 'screen.xterm-256color' })
    const terminal = new PlayerTerminal(tmux)
    terminal.follow({ env: { ...tmux.env, STY: '1.ttys001.mac' } })
    await terminal.clock.pass(100)
    terminal.type('a')
    await terminal.clock.pass(5_000)
    expect([terminal.written, tmux.orders]).toEqual(['', []])
  })
})

describe('REMOTE-46 followMonitor over the socket, in tmux', () => {
  const apis: LiveApi[] = []
  afterEach(() => { for (const api of apis.splice(0)) api.stop() })

  it('tells its part and marks it, and asks tmux to let nothing through', async () => {
    const api = new LiveApi()
    apis.push(api)
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    const following = terminal.follow({ env: { ...tmux.env, ...api.shell().env } })
    await vi.waitFor(() => { expect(terminal.written).toContain(MARK) })
    await terminal.light?.get()
    expect(api.page.calls.map(({ method }) => method)).toEqual(['hello', 'part.set', 'monitor.get'])
    expect(api.page.calls[1]).toMatchObject({ part: { cols: 40, rows: 10 } })
    await following.close()
    expect([tmux.orders, terminal.kinds(), terminal.clock.ends.size]).toEqual([[], [], 0])
  })

  it('does without an app that knows nothing of parts, whose scenes would lie anywhere, and asks the terminal', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'rt-old-'))
    let open = 0
    const server = createServer((socket) => {
      open += 1
      socket.once('close', () => { open -= 1 })
      socket.setEncoding('utf8').on('data', (text: string) => {
        const { id } = JSON.parse(text) as { readonly id: number }
        socket.write(`${JSON.stringify({ id, result: { ...FAKE_STATE, protocol: 1 } })}\n`)
      })
    })
    await new Promise<void>((done) => { server.listen(join(folder, 's'), done) })
    onTestFinished(() => {
      server.close()
      rmSync(folder, { recursive: true, force: true })
    })
    const tmux = new FakeTmux()
    const terminal = new PlayerTerminal(tmux)
    terminal.isRetroTerm = false
    terminal.follow({ env: { ...tmux.env, RETRO_TERM_SOCKET: join(folder, 's'), RETRO_TERM_TOKEN: 'any' } })
    await vi.waitFor(async () => {
      await terminal.clock.pass(50)
      expect(terminal.kinds()).toContain('hello')
    })
    await vi.waitFor(() => { expect(open).toBe(0) })
    expect([terminal.seen, terminal.written.includes(MARK)]).toEqual([[], false])
  })
})

describe('REMOTE-31 the terminal goes while a game runs', () => {
  it.each([
    ['tmux-256color', 'main', ''], ['tmux-256color', 'main', 'busy'], ['tmux-256color', 'alternate', 'busy'], ['xterm-256color', 'main', ''], ['xterm-256color', 'main', 'busy'],
  ] as const)('the game goes with it, as without us: %s, %s screen, %s', async (term, screen, how) => {
    const terminals = Array.from({ length: 6 }, () => new LiveTerminal(term, 'follow', screen, how))
    onTestFinished(() => { for (const terminal of terminals) terminal.stop() })
    await Promise.all(terminals.map(async (terminal) => {
      await vi.waitFor(() => { expect(terminal.text).toMatch(/game \d+/) }, 15_000)
      terminal.far.type('w')
      await vi.waitFor(() => { expect(terminal.text).toContain('light on') }, 15_000)
      await sleep(100)
      terminal.hangUp()
    }))
    await sleep(500)
    await vi.waitFor(() => { expect(terminals.filter(({ pid }) => isProcessAlive(pid))).toHaveLength(0) }, 4_000)
  }, 60_000)
})

describe.skipIf(TMUX === undefined)('REMOTE-40 with a real tmux and an empty configuration', () => {
  const opened: LiveTmux[] = []
  afterEach(() => { for (const tmux of opened.splice(0)) tmux.stop() })
  const start = (options?: LiveTmuxOptions): LiveTmux => {
    const tmux = new LiveTmux(options)
    opened.push(tmux)
    return tmux
  }

  /** The terminal knows the marks that can be seen, and no others can be. What has got lost meanwhile is told anew. */
  const agrees = (tmux: LiveTmux, cols: number, rows: number): Promise<void> => vi.waitFor(() => {
    expect(tmux.marks()).toEqual(['0,0', `${cols - 1},${rows - 1}`])
    expect(tmux.far.part).toEqual({ marks: tmux.digits().join(''), cols, rows })
  }, { timeout: 5_000, interval: 100 })

  it.each([
    ['q', 'main'], ['q', 'alternate'], ['Ctrl+C', 'main'], ['Ctrl+C', 'alternate'], ['SIGTERM', 'main'], ['SIGTERM', 'alternate'], ['SIGINT', 'main'], ['SIGHUP', 'main'], ['SIGQUIT', 'main'],
  ] as const)('has light, and after %s nothing is left of it on the %s screen: no option, no mark', async (how, screen) => {
    const tmux = start()
    await tmux.ready()
    const before = tmux.options()
    const game = await tmux.play('follow', screen)
    await tmux.lit()
    expect(tmux.options()).toBe('allow-passthrough on\n')
    expect(tmux.marks()).toEqual(['0,0', '79,22'])
    if (how === 'q') tmux.type('q')
    else if (how === 'Ctrl+C') tmux.type('\x03')
    else process.kill(game, how)
    await vi.waitFor(() => { expect(isProcessAlive(game)).toBe(false) }, 8_000)
    await expect.poll(() => tmux.options(), { timeout: 5_000 }).toBe(before)
    await expect.poll(() => tmux.far.heard.at(-1)?.kind, { timeout: 5_000 }).toBe('bye')
    // Whoever has died on the other screen has not given it back, as without us.
    expect([tmux.text().includes(MARK), tmux.other().includes(MARK)]).toEqual([false, false])
  }, 30_000)

  it('is told bye at every one of 20 ends, also behind a lot of text, and the option is off each time', async () => {
    const tmux = start()
    for (let count = 1; count <= 20; count += 1) {
      tmux.run('clear-history', '-t', '%0')
      tmux.type('clear\r')
      await tmux.play('follow', count % 2 === 0 ? 'main' : 'alternate')
      await tmux.lit()
      // All of it is still on its way when the game ends.
      tmux.type('e')
      await vi.waitFor(() => {
        const byes = new Set(tmux.far.heard.flatMap((message) => message.kind === 'bye' ? message.secret : []))
        expect(byes.size, `heard ${tmux.far.kinds().slice(-12).join(' ')}, and there is\n${tmux.text().trim().slice(-300)}`).toBe(count)
      }, 8_000)
      await tmux.ready()
      expect(tmux.options()).toBe('')
    }
  }, 120_000)

  it.each([
    ['its window is hidden', ['new-window', '/bin/sh']], ['its pane is in copy mode', ['copy-mode', '-t', '%0']], ['another pane is zoomed', ['split-window', '-Z', '/bin/sh']],
  ] as const)('ends at once when %s, for tmux lets nothing through then, however long one waits', async (_, order) => {
    const tmux = start()
    const game = await tmux.play('follow')
    await tmux.lit()
    tmux.run(...order)
    await sleep(200)
    const before = performance.now()
    process.kill(game, 'SIGTERM')
    while (isProcessAlive(game) && performance.now() - before < 8_000) await sleep(5)
    expect(performance.now() - before).toBeLessThan(2_000)
    expect(tmux.options()).toBe('')
  }, 30_000)

  it('leaves a program that has its own way with a signal alone, and is there again for the next one', async () => {
    const tmux = start()
    const game = await tmux.play('follow', 'main', 'own')
    await tmux.lit()
    for (let count = 1; count <= 2; count += 1) {
      process.kill(game, 'SIGTERM')
      await expect.poll(() => tmux.text().split('not yet').length, { timeout: 5_000 }).toBe(count + 1)
    }
    await expect.poll(() => tmux.marks().length, { timeout: 5_000 }).toBe(2)
    expect([isProcessAlive(game), tmux.options()]).toEqual([true, 'allow-passthrough on\n'])
    // For this one it has no listener.
    process.kill(game, 'SIGINT')
    await vi.waitFor(() => { expect(isProcessAlive(game)).toBe(false) }, 8_000)
    expect([tmux.options(), tmux.text().includes(MARK)]).toEqual(['', false])
  }, 30_000)

  it('does not keep a program alive whose packages wait until they are alone', async () => {
    const tmux = start()
    const game = await tmux.play('follow', 'main', 'package')
    await tmux.lit()
    process.kill(game, 'SIGTERM')
    await vi.waitFor(() => { expect(isProcessAlive(game)).toBe(false) }, 8_000)
    expect([tmux.options(), tmux.text().includes(MARK)]).toEqual(['', false])
  }, 30_000)

  it('after close() as well, while the game goes on, and it keeps what was set for the pane', async () => {
    const tmux = start()
    await tmux.ready()
    tmux.run('set-option', '-p', '-t', '%0', 'allow-passthrough', 'off')
    const before = tmux.options()
    expect(before).toBe('allow-passthrough off\n')
    await tmux.play('follow')
    await tmux.lit()
    expect(tmux.options()).toBe('allow-passthrough on\n')
    tmux.type('c')
    await expect.poll(() => tmux.text(), { timeout: 5_000 }).toContain('left')
    expect([tmux.options(), tmux.text().includes(MARK)]).toEqual([before, false])
    tmux.type('q')
    await tmux.ready()
    expect([tmux.options(), tmux.text().includes(MARK)]).toEqual([before, false])
  }, 30_000)

  it('the marks stay in the corners while rows go up, and none goes into the history', async () => {
    const tmux = start()
    await tmux.play('follow')
    await tmux.lit()
    tmux.type('s')
    await expect.poll(() => tmux.text(), { timeout: 5_000 }).toContain('row 39')
    await expect.poll(() => tmux.marks(), { timeout: 5_000 }).toEqual(['0,0', '79,22'])
    expect(tmux.text().split(MARK)).toHaveLength(3)
    tmux.type('q')
    await tmux.ready()
    expect(tmux.text()).not.toContain(MARK)
  }, 30_000)

  it('REMOTE-42 after a split they are in the corners of the smaller pane, and the monitor knows its size', async () => {
    const tmux = start()
    const game = await tmux.play('follow', 'alternate')
    await tmux.lit()
    tmux.run('split-window', '-d', '-h', '-t', '%0', '/bin/sh')
    await expect.poll(() => tmux.marks(), { timeout: 5_000 }).toEqual(['0,0', '39,22'])
    await agrees(tmux, 40, 23)
    tmux.run('kill-pane', '-t', '%1')
    await expect.poll(() => tmux.marks(), { timeout: 5_000 }).toEqual(['0,0', '79,22'])
    process.kill(game, 'SIGTERM')
    await expect.poll(() => tmux.text().includes(MARK), { timeout: 5_000 }).toBe(false)
  }, 30_000)

  it('REMOTE-42 on the main screen, where tmux wraps rows anew, each size has marks of its own in the corners, and no other can be seen', async () => {
    const tmux = start({ conf: 'set -g status off\nset -g window-size manual\n' })
    await tmux.play('follow')
    await tmux.lit()
    tmux.type('s')
    await expect.poll(() => tmux.text(), { timeout: 5_000 }).toContain('row 39')
    const sizes = [[53, 24], [52, 24], [52, 20], [60, 30], [40, 30], [41, 24], [80, 24], [30, 12], [80, 40], [79, 39], [53, 39], [52, 60], [26, 24], [80, 24]] as const
    const told = new Set<unknown>()
    for (const [cols, rows] of sizes) {
      tmux.run('resize-window', '-t', '%0', '-x', String(cols), '-y', String(rows))
      await expect.poll(() => tmux.marks(), { timeout: 5_000 }).toEqual(['0,0', `${cols - 1},${rows - 1}`])
      await agrees(tmux, cols, rows)
      told.add(tmux.digits().join(''))
      // tmux takes a row with a mark for a full one, so it may stand in two parts, or beside the next one. But letters are only
      // missing where a first mark has stood, at the beginning of a row.
      const letters = tmux.run('capture-pane', '-p', '-t', '%0').replaceAll(/[\p{M}\s]/gu, '').replaceAll(MARK, '').replace(/^.*?(?=game\d)/, '')
      expect(letters, `${cols} by ${rows}`).toMatch(/^(?:r?ow\d+|g?ame\d+|l?ight(?:on|off))+$/)
    }
    expect(told.size).toBe(sizes.length)
    tmux.type('q')
    await tmux.ready()
    expect(tmux.marks()).toEqual([])
  }, 60_000)

  it('REMOTE-42 a pane of the main screen keeps its light when it changes places with one that is narrower by one column', async () => {
    const tmux = start()
    await tmux.play('follow')
    await tmux.lit()
    tmux.run('split-window', '-d', '-h', '-l', '39', '-t', '%0', '/bin/sh')
    for (let count = 0; count < 6; count += 1) {
      tmux.run('swap-pane', '-d', '-s', '%0', '-t', '%1')
      const [cols = 0, rows = 0] = tmux.run('display-message', '-p', '-t', '%0', '#{pane_width} #{pane_height}').split(' ').map(Number)
      await expect.poll(() => tmux.marks(), { timeout: 5_000 }).toEqual(['0,0', `${cols - 1},${rows - 1}`])
      await agrees(tmux, cols, rows)
    }
  }, 30_000)

  it('REMOTE-43 asks nothing while the pane beside it is active, and has its light with the first key', async () => {
    const tmux = start()
    await tmux.ready()
    tmux.type(`tmux -S ${tmux.folder}/sock split-window -h /bin/sh; ${process.execPath} game.mjs follow\r`)
    await expect.poll(() => tmux.text(), { timeout: 8_000 }).toMatch(/game \d+/)
    await sleep(500)
    expect([tmux.far.heard, tmux.options()]).toEqual([[], ''])
    tmux.run('select-pane', '-t', '%0')
    tmux.type('w')
    await tmux.lit()
    expect(tmux.run('capture-pane', '-p', '-t', '%1')).not.toContain('1979')
  }, 30_000)

  it('REMOTE-42 without UTF-8 it has light, and no mark is written', async () => {
    const tmux = start({ env: { LANG: 'C', LC_ALL: 'C' } })
    await tmux.play('follow')
    await expect.poll(() => tmux.text(), { timeout: 8_000 }).toContain('light on')
    await sleep(300)
    expect(tmux.text()).not.toMatch(/\p{Co}|_/u)
    tmux.type('q')
    await tmux.ready()
    expect(tmux.options()).toBe('')
  }, 30_000)

  it('REMOTE-45 in a tmux in a tmux', async () => {
    const server = start()
    await server.ready()
    const mac = start({ conf: 'set -g allow-passthrough on\n', inside: server })
    // The one that is typed into last says what terminal it is.
    await expect.poll(() => server.run('list-clients', '-F', '#{client_termname}'), { timeout: 8_000 }).toMatch(/tmux|screen/)
    server.run('detach-client', '-a', '-t', server.run('list-clients', '-F', '#{client_termname} #{client_tty}').split('\n').find((line) => /^(?:tmux|screen)/.test(line))?.split(' ')[1] ?? '')
    mac.type(`${process.execPath} ${server.folder}/game.mjs follow\r`)
    await expect.poll(() => server.text(), { timeout: 8_000 }).toMatch(/game \d+/)
    await sleep(300)
    expect(mac.far.heard).toEqual([])
    mac.type('w')
    await server.lit()
    expect(mac.far.kinds().slice(0, 2)).toEqual(['hello', 'open'])
    mac.type('q')
    await server.ready()
    expect([server.options(), server.text().includes(MARK)]).toEqual(['', false])
  }, 30_000)

  it('REMOTE-46 a program that uses connect has its part marked, and sets no option', async () => {
    const api = new LiveApi()
    onTestFinished(() => { api.stop() })
    const tmux = start({ env: api.shell().env })
    await tmux.play('connect', 'alternate')
    await tmux.lit()
    expect([tmux.options(), tmux.far.heard]).toEqual(['', []])
    expect(api.page.calls.find(({ method }) => method === 'part.set')).toMatchObject({ part: { cols: 80, rows: 23 } })
    tmux.type('q')
    await tmux.ready()
    expect([tmux.text().includes(MARK), tmux.other().includes(MARK)]).toEqual([false, false])
  }, 30_000)
})
