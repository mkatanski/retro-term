import type { OpenChannels } from '@shared/ipc'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createFakeMain, createFakeTimers, settled } from '../channels/testing'
import type { ScreenKind } from '../contracts/test-api'
import { rowText } from '../terminal/testing'
import type { TerminalSession } from '../terminal'
import { createChannels, failedLeds } from './channels'

const METRICS = { cols: 20, rows: 4, cellWidth: 20, cellHeight: 40, originX: 0, originY: 0 }

/** The bank with everything around it in the hands of the test; `log` holds what the monitor was told. */
async function setup() {
  const main = createFakeMain()
  const log: string[] = []
  const timers = createFakeTimers(1)
  const remembered: OpenChannels[] = []
  const scene = {
    shown: 'terminal' as ScreenKind,
    hasFocus: true,
    mayChange: true,
    historyLines: 10_000,
    get t() { return timers.now() },
    set t(t: number) { timers.pass(t - timers.now()) },
  }
  const note = (name: string) => (...args: readonly unknown[]): void => { log.push([name, ...args].join(' ')) }
  let attached: TerminalSession | null = null
  const bank = createChannels({
    bridge: {
      pty: main.pty,
      app: { info: () => Promise.reject(new Error('not asked')), setCallsWaiting: note('waiting'), setDockProgress: () => undefined },
      channels: { restored: () => Promise.reject(new Error('not asked')), remember: (channels) => { remembered.push(channels) } },
      files: { pathOf: () => '', readPicture: () => Promise.resolve(null) },
    },
    clock: timers,
    restored: null,
    hasSharedMemory: false,
    wake: () => undefined,
    view: () => ({ metrics: METRICS, dpr: 2 }),
    settings: { get current() { return { ...DEFAULT_SETTINGS, historyLines: scene.historyLines } } },
    screens: { get shown() { return scene.shown }, uncover: note('uncover') },
    lifecycle: { skipBoot: note('skip boot'), powerOff: note('power off') },
    page: { setChannel: note('channel'), setTitle: note('title') },
    mirror: { flush: (source) => { log.push(`mirror ${source === attached ? 'shown' : 'other'}`) } },
    status: { setShellNotice: (notice) => { if (notice !== null) log.push(`notice ${notice}`) } },
    director: {
      mayTextFlash: () => false,
      mayChange: () => {
        log.push('may change?')
        return scene.mayChange
      },
      activity: (_, chars) => { log.push(`activity ${chars}`) },
      bell: () => { log.push('flash') },
      commandStarted: () => { log.push('command') },
      commandFinished: (_, exitCode) => { log.push(`finished ${exitCode}`) },
      channelShown: (_, fault) => { log.push(`turned, fault ${fault}`) },
      calls: note('calls'),
    },
    audio: { relay: note('relay'), bell: note('bell'), chime: note('chime') },
    osd: { notice: (text) => { log.push(`osd ${text}`) } },
    echo: { arrived: () => undefined, parsed: () => undefined },
    keys: { drop: note('drop keys') },
    hasFocus: () => scene.hasFocus,
    attach: (session) => { attached = session },
    onOutput: note('output'),
    onProgress: note('progress'),
    onCopy: () => undefined,
    onTouched: () => undefined,
    stream: () => ({ said: () => undefined, ended: () => undefined, reset: () => undefined }),
  })
  void bank.start()
  await main.answer('one')
  const atStart = [...log]
  log.length = 0
  return { main, bank, log, scene, remembered, atStart, attached: () => attached }
}

type App = Awaited<ReturnType<typeof setup>>

async function openSecond(app: App): Promise<void> {
  app.bank.openNew()
  await app.main.answer('two')
}

/** Everything written so far has been parsed. */
async function parsed(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await settled()
}

describe('createChannels', () => {
  it('shows the first channel without any of the noise of a switch', async () => {
    const { atStart, attached, bank } = await setup()
    expect(atStart).toEqual(['channel 1', 'title The shell', 'progress', 'mirror shown', 'title zsh'])
    expect(attached()).toBe(bank.shown.session)
  })

  it('CHAN-03 CHAN-04 title, mirror, input and lamps change with the channel, with a click and a word on the screen', async () => {
    const app = await setup()
    await openSecond(app)
    expect(app.log.slice(0, 7)).toEqual(['channel 2', 'title zsh', 'progress', 'mirror shown', 'turned, fault false', 'osd CHANNEL 2', 'relay'])
    expect(app.attached()).toBe(app.bank.shown.session)
    app.log.length = 0
    app.bank.show(1)
    expect(app.log).toContain('channel 1')
    expect(app.log).not.toContain('uncover')
  })

  it('TERM-16 a new channel has the history that is set', async () => {
    const app = await setup()
    app.scene.historyLines = 1_000
    await openSecond(app)
    expect(app.bank.open.map(({ session }) => session.history)).toEqual([10_000, 1_000])
  })

  it('CHAN-09 a closed channel is told of after the one that is shown now, with the way back', async () => {
    const app = await setup()
    await openSecond(app)
    app.log.length = 0
    app.bank.close(2)
    expect(app.log.filter((line) => line.startsWith('osd'))).toEqual(['osd CHANNEL 1', 'osd CHANNEL 1 - CMD+SHIFT+T REOPENS 2'])
    expect(app.log).toEqual(expect.arrayContaining(['drop keys', 'uncover']))
    app.log.length = 0
    app.bank.undoClose()
    expect(app.log).toContain('channel 2')
    expect(app.log.filter((line) => line.startsWith('osd'))).toEqual(['osd CHANNEL 2'])
    expect(app.attached()).toBe(app.bank.shown.session)
  })

  it('APP-17 main hears which channels there are, where their shells are, and nothing of those that are closed', async () => {
    const app = await setup()
    expect(app.remembered).toEqual([{ open: [{ number: 1, id: 'one', folder: null }], shown: 1 }])
    await openSecond(app)
    app.main.data('one', '\x1b]7;file://mac.local/tmp\x07')
    await parsed()
    app.scene.t += 1
    const one = { number: 1, id: 'one', folder: '/tmp' }
    expect(app.remembered.at(-1)).toEqual({ open: [one, { number: 2, id: 'two', folder: null }], shown: 2 })
    app.bank.close(2)
    app.scene.t += 1
    expect(app.remembered.at(-1)).toEqual({ open: [one], shown: 1 })
    app.bank.close(1)
    expect(app.remembered.at(-1)).toEqual({ open: [], shown: 1 })
  })

  it('CHAN-06 a background channel goes on parsing and leaves the monitor alone', async () => {
    const app = await setup()
    const [first] = app.bank.open
    await openSecond(app)
    app.log.length = 0
    app.main.data('one', '\x1b]2;build\x07\x1b]133;C\x07hello\x1b]133;D;1\x07')
    await parsed()
    expect(app.log).toEqual([])
    first?.session.sync()
    expect(first === undefined ? '' : rowText(first.session, 0)).toBe('hello')
    app.bank.show(1)
    expect(app.log).toContain('title build')
    expect(app.log).toContain('turned, fault true')
  })

  it('COLOR-08 COLOR-07 new colours of the channel shown wait for the budget, those of another come up with it', async () => {
    const app = await setup()
    const [first] = app.bank.open
    if (first === undefined) return expect.fail('no channel')
    const { session } = first
    const full = `\x1b[44m${' '.repeat(80)}\x1b[H`
    const seen = (): number => {
      session.sync()
      return session.grid.bg[0] ?? 0
    }
    app.main.data('one', full)
    await parsed()
    const blue = seen()
    app.scene.mayChange = false
    app.log.length = 0
    app.main.data('one', '\x1b]4;4;#ffffff\x07')
    await parsed()
    expect(seen()).toBe(blue)
    expect(app.log).toContain('may change?')
    app.scene.mayChange = true
    expect(seen()).toBe(0xffffff)

    await openSecond(app)
    app.main.data('one', '\x1b]104\x07')
    await parsed()
    app.scene.mayChange = false
    app.bank.show(1)
    expect(seen()).toBe(blue)
  })

  it('reports what happens in the channel shown', async () => {
    const { main, log } = await setup()
    main.data('one', 'abc\x07\x1b]133;C\x07\x1b]133;D;2\x07')
    await parsed()
    expect(log[0]).toMatch(/^activity \d+$/)
    expect(log.slice(1)).toEqual(['output', 'flash', 'bell', 'command', 'finished 2'])
  })

  it('CALL-03 a call lights the lamp, tells main and sounds once; its answer takes all back', async () => {
    const app = await setup()
    await openSecond(app)
    app.log.length = 0
    app.main.data('one', '\x1b]9;done\x07')
    await parsed()
    expect(app.log).toEqual(['chime', 'calls 1', 'waiting 1'])
    app.log.length = 0
    app.bank.show(1)
    app.bank.seen(app.scene.t)
    expect(app.log).toContain('calls 0')
    expect(app.log).toContain('waiting 0')
  })

  it('CALL-02 the channel shown calls, too, while the settings stand in front of it', async () => {
    const { main, scene, log, bank } = await setup()
    main.data('one', '\x07')
    await parsed()
    expect(log).not.toContain('chime')
    scene.shown = 'settings'
    main.data('one', '\x07')
    await parsed()
    expect(log).toContain('chime')
    bank.seen(scene.t)
    expect(bank.calling).toEqual([1])
    scene.shown = 'terminal'
    bank.seen(scene.t)
    expect(bank.calling).toEqual([])
  })

  it('CHAN-05 PANEL-06 when the shell shown ends, whatever covers it goes first and the key that ended it means nothing more', async () => {
    const app = await setup()
    await openSecond(app)
    app.log.length = 0
    app.scene.t += 60
    app.main.exit('two', 0)
    await parsed()
    expect(app.bank.shown.number).toBe(1)
    expect(app.log).toEqual(expect.arrayContaining(['uncover', 'drop keys', 'channel 1']))
    app.log.length = 0
    app.main.exit('one', 0)
    await parsed()
    expect(app.log).toEqual(['drop keys', 'uncover', 'power off'])
  })

  it('CHAN-07 SHELL-06 a shell that fails in the channel shown gets the screen, once', async () => {
    const app = await setup()
    app.bank.openNew()
    app.log.length = 0
    await app.main.refuse('no such file')
    await parsed()
    const notice = app.log.filter((entry) => entry.startsWith('notice'))
    expect(notice[0]).toContain('no such file')
    expect(app.log.filter((entry) => entry === 'uncover')).toHaveLength(1)
    expect(app.log).toContain('skip boot')
  })

  it('a failed shell has no power, and its fault lamp is lit; a call goes on', () => {
    expect(failedLeds({ power: 1, activity: 1, fault: 0, call: 0.5 })).toEqual({ power: 0, activity: 0, fault: 1, call: 0.5 })
  })
})
