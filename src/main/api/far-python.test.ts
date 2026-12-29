import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { API_PROTOCOL, isApiMethod, parseCall } from '@shared/api'
import { spawn } from 'node-pty'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { LiveTmux, TMUX } from './live-tmux'
import { unwrap } from './fake-tmux'
import { FarMonitor } from './player-terminal'

// The example for other languages, in a pseudo terminal. Starting Python takes a while on a busy machine.
vi.setConfig({ testTimeout: 40_000 })
const WAIT = { timeout: 12_000 }

const PROGRAM = resolve('sdk/examples/far.py')
const hasPython = spawnSync('python3', ['--version']).status === 0

const IMPORT = `
import importlib.util, os, select, sys, time, types, tty
spec = importlib.util.spec_from_file_location("far", ${JSON.stringify(PROGRAM)})
far = importlib.util.module_from_spec(spec)
spec.loader.exec_module(far)
`
/** A program of somebody else around the class: it calls the monitor ten times a second. */
const BUSY = `${IMPORT}
tty.setraw(0)
monitor = far.FarMonitor("busy", lambda what, about: None)
while True:
    typed = monitor.tick()
    if select.select([0], [], [], 0.1)[0]:
        typed += monitor.read(os.read(0, 4096))
    monitor.call("lamps.set", activity=0.5)
    if b"q" in typed:
        break
monitor.bye()
`
/** The example itself, for which time passes eight times as fast. */
const FAST = `${IMPORT}
far.time = types.SimpleNamespace(monotonic=lambda: 8 * time.monotonic(), sleep=time.sleep)
far.main()
`
/** One whose listener fails on the very last answer. */
const FAILS = `${IMPORT}
def heard(what, about):
    if what == "error":
        raise RuntimeError("this listener is broken")
tty.setraw(0)
monitor = far.FarMonitor("fails", heard)
while not monitor.is_lit:
    monitor.tick()
    if select.select([0], [], [], 0.1)[0]:
        monitor.read(os.read(0, 4096))
monitor.call("there.is.none")
monitor.bye()
`

function start(far?: Partial<FarMonitor>, args: readonly string[] = [PROGRAM], term = 'xterm-256color'): { readonly far: FarMonitor; readonly text: () => string; readonly code: Promise<number>; readonly pid: number } {
  const pty = spawn('python3', [...args], { name: term, cols: 80, rows: 24, env: { PATH: process.env.PATH, HOME: '/nowhere', TERM: term } })
  const monitor = Object.assign(new FarMonitor((text) => { pty.write(text) }), far)
  let text = ''
  pty.onData((data) => {
    text += data
    // A tmux on the side of the player hands on what is wrapped for it.
    monitor.read(term.startsWith('tmux') ? unwrap(data).join('') : data)
  })
  const code = new Promise<number>((done) => { pty.onExit(({ exitCode }) => { done(exitCode) }) })
  onTestFinished(() => { pty.kill('SIGKILL') })
  return { far: monitor, text: () => text, code, pid: pty.pid }
}
const refused = (far: FarMonitor): unknown[] => far.calls.filter(({ method, params }) => !isApiMethod(method) || 'problem' in parseCall(method, params))
const methods = (far: FarMonitor): string[] => far.calls.map(({ method }) => method)

describe.skipIf(!hasPython)('REMOTE-53 the example far.py', () => {
  it('asks, opens, works the monitor, gives receipts, and says bye', async () => {
    const { far, text, code } = start()
    await expect.poll(() => methods(far), WAIT).toEqual(['monitor.set', 'keys.set', 'scene.show'])
    expect(refused(far)).toEqual([])
    const open = far.heard.find((message) => message.kind === 'open')
    expect(JSON.parse(open?.kind === 'open' ? open.text : '')).toEqual({ name: 'lighthouse', protocol: API_PROTOCOL, part: null })
    expect(text()).toContain('THE MONITOR IS YOURS, CHANNEL 1')
    far.say({ method: 'key', params: { key: 1, action: 'press' } })
    await expect.poll(() => far.calls.length, WAIT).toBe(4)
    // Three pieces, with a letter in between.
    far.type('ab\x1b]1979;sa')
    far.type('y:00000000:0:0\x1b\\\x1b')
    await expect.poll(text, WAIT).toContain('YOU TYPED: ab.')
    const last = far.receipts.at(-1)
    await expect.poll(() => { const said = far.heard.at(-1); return said?.kind === 'here' ? said.typed.receipt : null }, WAIT).toBe(last)
    far.type('q')
    expect(await code).toBe(0)
    expect(far.heard.at(-1)?.kind).toBe('bye')
    expect(text()).not.toMatch(/ERROR|Traceback/)
  })

  it('begins again after `gone`, and not after `refused`', async () => {
    const { far, text } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    far.end('gone')
    await expect.poll(() => [far.hellos, far.calls.length], WAIT).toEqual([2, 6])
    far.end('refused')
    await expect.poll(text, WAIT).toMatch(/THE MONITOR HAS GONE[^]*THE MONITOR HAS GONE/)
    far.type('x')
    await expect.poll(text, WAIT).toContain('YOU TYPED: x')
    expect(far.hellos).toBe(2)
  })

  it('asks again after `gone` when nobody answers at once, for by then it knows that there is a monitor', async () => {
    const { far } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    far.isBusy = true
    far.end('gone')
    await expect.poll(() => far.count('hello'), WAIT).toBeGreaterThanOrEqual(3)
    far.isBusy = false
    await expect.poll(() => far.calls.length, WAIT).toBe(6)
  })

  it('says every second that it is there and what it has got, also when it calls all the time', async () => {
    const { far } = start({}, ['-c', BUSY])
    await expect.poll(() => far.calls.length, WAIT).toBeGreaterThan(5)
    const from = Date.now()
    const before = far.count('here')
    await expect.poll(() => far.count('here') - before, WAIT).toBeGreaterThanOrEqual(3)
    expect(Date.now() - from).toBeLessThan(6_000)
    const here = far.heard.findLast((message) => message.kind === 'here')
    expect(far.receipts).toContain(here?.kind === 'here' ? here.typed.receipt : null)
  })

  it('gives the terminal back when a second signal comes while it still waits for an answer', async () => {
    const { far, text, code, pid } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    const say = far.say.bind(far)
    far.say = () => undefined
    say({ method: 'key', params: { key: 1, action: 'press' } })
    await expect.poll(() => far.calls.length, WAIT).toBe(4)
    process.kill(pid, 'SIGTERM')
    await new Promise((done) => { setTimeout(done, 250) })
    process.kill(pid, 'SIGHUP')
    await code
    expect(text().endsWith('\x1b[?25h\x1b[?1049l')).toBe(true)
    expect(far.kinds().at(-1)).toBe('bye')
  })

  it('gives it back, too, when two signals come at the same moment', async () => {
    const { far, text, code, pid } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    for (const signal of ['SIGSTOP', 'SIGHUP', 'SIGTERM', 'SIGINT', 'SIGCONT']) process.kill(pid, signal)
    await code
    expect(text()).toContain('\x1b[?25h\x1b[?1049l')
    expect(far.kinds().at(-1)).toBe('bye')
  })

  it('behind a tmux of the player asks with the first key, counts what is typed, and makes sure that it is heard after a silence', async () => {
    const { far } = start({}, ['-c', FAST], 'tmux-256color')
    await new Promise((done) => { setTimeout(done, 1_000) })
    expect(far.kinds()).toEqual([])
    far.type('a')
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    const told = (): unknown => { const said = far.heard.findLast(({ kind }) => kind === 'here'); return said?.kind === 'here' ? [said.typed.keys, said.typed.orders] : null }
    // The mouse moves, clicks, and moves again; and a key.
    far.type('\x1b[<35;5;5M')
    far.type('\x1b[<0;5;5M\x1b[<0;5;5m\x1b[<35;6;5M')
    far.type('b')
    await expect.poll(told, WAIT).toEqual([1, 2])
    await new Promise((done) => { setTimeout(done, 2_000) })
    expect(methods(far)).not.toContain('monitor.get')
    // Nobody answers any more, so after a while it asks anew.
    const say = far.say.bind(far)
    far.say = () => undefined
    far.type('c')
    await expect.poll(() => methods(far), WAIT).toContain('monitor.get')
    far.say = say
    // Which pane is active nobody can tell here, so that takes a key as well.
    await new Promise((done) => { setTimeout(done, 1_500) })
    far.type('d')
    await expect.poll(() => far.count('hello'), WAIT).toBeGreaterThanOrEqual(2)
  })

  it('takes out an answer that is cut behind its first letters for longer than a key may wait', async () => {
    const { far, text } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    const cut = far.type
    const said: string[] = []
    Object.assign(far, { type: (words: string) => { said.push(words) } })
    far.say({ method: 'key', params: { key: 1, action: 'press' } })
    const [answer = ''] = said
    for (const piece of [answer.slice(0, 1), answer.slice(1, 5), answer.slice(5)]) {
      cut(piece)
      await new Promise((done) => { setTimeout(done, 400) })
    }
    Object.assign(far, { type: cut })
    await expect.poll(text, WAIT).toContain('ITS LIGHT TURNS LEFT')
    cut('x')
    await expect.poll(text, WAIT).toMatch(/YOU TYPED: \.x/)
  })

  it('waits for the answers before it says bye, so that none stands at the prompt', async () => {
    const { far, code } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    // Its last call has no answer yet.
    const [say, held] = [far.say.bind(far), [] as object[]]
    far.say = (message) => { held.push(message) }
    far.type('\x1b]1979;')
    say({ method: 'key', params: { key: 1, action: 'press' } })
    await expect.poll(() => held.length, WAIT).toBe(1)
    far.type('q')
    await new Promise((done) => { setTimeout(done, 400) })
    expect(far.count('bye')).toBe(0)
    for (const message of held) say(message)
    expect(await code).toBe(0)
    expect(far.kinds().at(-1)).toBe('bye')
  })

  it('is not brought down by nonsense under its own tag', async () => {
    const { far, text } = start()
    await expect.poll(() => far.calls.length, WAIT).toBe(3)
    for (const words of ['say', 'say:', `say:${far.tag}`, `say:${far.tag}:0:__`, `say:${far.tag}:00000000:A`, `say:${far.tag}:00000000:bm9uc2Vuc2U`, `say:${far.tag}:00000000:W10`, `hi:1:${far.tag}`, `hi:1:${far.tag}:x`, `later:${far.tag}:a;b`, `end:${far.tag}`.slice(0, -1)]) far.type(`\x1b]1979;${words}\x1b\\`)
    for (const message of [{ method: 'later' }, { id: ['a'], result: null }, { id: { a: 1 }, result: null }]) far.say(message)
    far.type('x')
    await expect.poll(text, WAIT).toContain('YOU TYPED: x')
    expect(text()).not.toMatch(/Traceback|GONE/)
  })

  it('is the same in text in another terminal, and asks once', async () => {
    const { far, text, code } = start({ isRetroTerm: false })
    await expect.poll(() => far.kinds(), WAIT).toEqual(['hello'])
    far.type('hey')
    await expect.poll(text, WAIT).toContain('YOU TYPED: hey')
    expect(text()).toContain('NO MONITOR YET')
    far.type('q')
    expect(await code).toBe(0)
    expect(far.kinds()).toEqual(['hello'])
  })

  it.skipIf(TMUX === undefined)('has its light in a tmux that nobody has configured, shows where it is, and puts everything back', async () => {
    const tmux = new LiveTmux()
    onTestFinished(() => { tmux.stop() })
    await tmux.ready()
    tmux.type(`python3 ${PROGRAM}\r`)
    await expect.poll(() => methods(tmux.far), WAIT).toEqual(['monitor.set', 'keys.set', 'scene.show'])
    await expect.poll(() => tmux.marks(), WAIT).toEqual(['0,0', '79,22'])
    expect(tmux.far.part).toMatchObject({ marks: tmux.digits().join(''), cols: 80, rows: 23 })
    // Two keys, and Esc, which might have been an order to tmux; and all of it is told.
    tmux.type('ab')
    tmux.type('\x1b')
    const told = (): unknown => { const said = tmux.far.heard.findLast(({ kind }) => kind === 'here'); return said?.kind === 'here' ? [said.typed.keys, said.typed.orders] : null }
    await expect.poll(told, WAIT).toEqual([2, 1])
    // The next key belongs to the Esc.
    tmux.type('c')
    await expect.poll(told, WAIT).toEqual([2, 2])
    expect(tmux.far.calls.map(({ method }) => method)).not.toContain('monitor.get')
    tmux.resize(100, 30)
    await expect.poll(() => tmux.marks(), WAIT).toEqual(['0,0', '99,28'])
    await expect.poll(() => tmux.far.part, WAIT).toMatchObject({ marks: tmux.digits().join(''), cols: 100, rows: 29 })
    expect(tmux.options()).toContain('allow-passthrough on')
    tmux.type('q')
    await tmux.ready()
    expect(tmux.far.heard.at(-1)?.kind).toBe('bye')
    expect([tmux.options().trim(), tmux.marks(), refused(tmux.far)]).toEqual(['', [], []])
  })

  it.skipIf(TMUX === undefined)('leaves neither a mark nor the option behind, also where there is no other screen, and when the program around it fails', async () => {
    const tmux = new LiveTmux({ conf: 'set -g alternate-screen off\n' })
    onTestFinished(() => { tmux.stop() })
    await tmux.ready()
    tmux.type(`python3 ${PROGRAM}\r`)
    await expect.poll(() => tmux.marks(), WAIT).toEqual(['0,0', '79,22'])
    tmux.type('q')
    await expect.poll(() => tmux.far.kinds().at(-1), WAIT).toBe('bye')
    await expect.poll(() => [tmux.marks(), tmux.options().trim()], WAIT).toEqual([[], ''])

    const script = join(tmux.folder, 'fails.py')
    writeFileSync(script, FAILS)
    const say = tmux.far.say.bind(tmux.far)
    tmux.far.say = (message) => { say('id' in message && message.id === 1 ? { id: 1, error: { code: -32601, message: 'none' } } : message) }
    tmux.type(`clear; stty sane; python3 ${script}; stty sane\r`)
    await expect.poll(() => tmux.text(), WAIT).toContain('this listener is broken')
    await expect.poll(() => [tmux.far.kinds().at(-1), tmux.options().trim()], WAIT).toEqual(['bye', ''])
  })
})
