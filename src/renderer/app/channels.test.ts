import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createFakeMain, settled } from '../channels/testing'
import type { ScreenKind } from '../contracts/test-api'
import { rowText } from '../terminal/testing'
import type { TerminalSession } from '../terminal'
import { createChannels, failedLeds } from './channels'

const METRICS = { cols: 20, rows: 4, cellWidth: 10, cellHeight: 20, originX: 0, originY: 0 }

/** The bank with everything around it in the hands of the test; `log` holds what the monitor was told. */
async function setup() {
  const main = createFakeMain()
  const log: string[] = []
  const scene = { t: 1, shown: 'terminal' as ScreenKind, hasFocus: true }
  const note = (name: string) => (...args: readonly unknown[]): void => { log.push([name, ...args].join(' ')) }
  let attached: TerminalSession | null = null
  const bank = createChannels({
    bridge: { pty: main.pty, app: { info: () => Promise.reject(new Error('not asked')), setCallsWaiting: note('waiting') } },
    now: () => scene.t,
    wake: () => undefined,
    view: () => ({ metrics: METRICS, dpr: 2 }),
    settings: { current: DEFAULT_SETTINGS },
    screens: { get shown() { return scene.shown }, uncover: note('uncover') },
    lifecycle: { skipBoot: note('skip boot'), powerOff: note('power off') },
    page: { setChannel: note('channel'), setTitle: note('title') },
    mirror: { flush: (source) => { log.push(`mirror ${source === attached ? 'shown' : 'other'}`) } },
    status: { setShellNotice: (notice) => { if (notice !== null) log.push(`notice ${notice}`) } },
    director: {
      mayTextFlash: () => false,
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
    onCopy: () => undefined,
  })
  void bank.start()
  await main.answer('one')
  const atStart = [...log]
  log.length = 0
  return { main, bank, log, scene, atStart, attached: () => attached }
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
    expect(atStart).toEqual(['channel 1', 'title The shell', 'mirror shown', 'title zsh'])
    expect(attached()).toBe(bank.shown.session)
  })

  it('CHAN-03 CHAN-04 title, mirror, input and lamps change with the channel, with a click and a word on the screen', async () => {
    const app = await setup()
    await openSecond(app)
    expect(app.log.slice(0, 6)).toEqual(['channel 2', 'title zsh', 'mirror shown', 'turned, fault false', 'osd CHANNEL 2', 'relay'])
    expect(app.attached()).toBe(app.bank.shown.session)
    app.log.length = 0
    app.bank.show(1)
    expect(app.log).toContain('channel 1')
    expect(app.log).not.toContain('uncover')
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
