import { MAX_CHANNELS } from '@shared/commands'
import { describe, expect, it, vi } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { TerminalSession } from '../terminal'
import { screenText } from '../terminal/testing'
import type { ImageLayer } from '../images'
import type { Channel, ChannelBankOptions } from './channel'
import { createChannelBank } from './channel-bank'
import { MOST_CLOSED, UNDO_SECONDS } from './closed-channels'
import { createFakeMain, createFakeTimers, settled } from './testing'

function createFakeImages() {
  return {
    /** Stands for picture data that the terminal must not see. */
    receive: vi.fn<ImageLayer['receive']>((data, write) => { write(data.replace(/<picture.*?>/g, '')) }),
    visible: () => [],
    isAnimating: () => false,
    nextChange: () => Infinity,
    dispose: vi.fn<() => void>(),
  } satisfies ImageLayer
}

function setup(restored: ChannelBankOptions['restored'] = null) {
  const main = createFakeMain()
  const timers = createFakeTimers(100)
  /** Moving it on runs the timers that are due by then. */
  const clock = {
    get time() { return timers.now() },
    set time(t: number) { timers.pass(t - timers.now()) },
  }
  const window = { cols: 40, rows: 6, focused: true }
  const settings = { callAfter: 10, callPrograms: true }
  const events: string[] = []
  const images = new Map<number, ReturnType<typeof createFakeImages>>()
  const parsed = vi.fn<(channel: Channel) => void>()
  const output = vi.fn<(channel: Channel, chars: number) => void>()
  const touched = vi.fn<(channel: Channel) => void>()
  const log = (text: string): void => { events.push(text) }
  const options: ChannelBankOptions = {
    pty: main.pty,
    size: () => ({ cols: window.cols, rows: window.rows }),
    create: (number) => {
      const layer = createFakeImages()
      images.set(number, layer)
      const session = new TerminalSession({ cols: window.cols, rows: window.rows, scrollback: 50, now: () => clock.time, mayFlash: () => true })
      return { session, images: layer }
    },
    now: () => clock.time,
    later: timers.later,
    restored,
    callSettings: () => settings,
    isSeen: (channel) => window.focused && channel === bank.shown,
    onShown: (channel, previous) => { log(`show ${channel.number} after ${previous?.number ?? 'none'}`) },
    onOutput: output,
    onParsed: parsed,
    onTitle: (channel) => { log(`title ${channel.number} ${channel.title}`) },
    onBell: (channel) => { log(`bell ${channel.number}`) },
    stream: (channel) => ({ said: (data) => { log(`stream ${channel.number} ${data}`) }, ended: () => undefined, reset: () => undefined }),
    onTouched: touched,
    onCopy: (channel, encoded) => { log(`copy ${channel.number} ${encoded}`) },
    onCommand: (channel, exitCode) => { log(`command ${channel.number} ${exitCode ?? 'started'}`) },
    onCall: (channel) => { log(`call ${channel.number}`) },
    onProgress: (channel) => { log(`progress ${channel.number}`) },
    onChange: vi.fn<() => void>(),
    onClosed: (channel) => { log(`closed ${channel.number}`) },
    onEmpty: (exitCode) => { log(`empty ${exitCode}`) },
  }
  const bank = createChannelBank(options)
  const numbers = (): number[] => bank.open.map(({ number }) => number)
  const channel = (number: number): Channel => {
    const found = bank.open.find((candidate) => candidate.number === number)
    if (found === undefined) throw new Error(`Channel ${number} is not open`)
    return found
  }
  /** Resolves once everything sent so far has been parsed, in the background, too. */
  const quiet = async (): Promise<void> => {
    for (let round = 0; round < 12; round += 1) await settled()
  }
  return {
    main, bank, clock, timers, window, settings, events, images, output, parsed, touched, numbers, channel, quiet,
    onChange: options.onChange,
    screen: (target: Channel): string => {
      target.session.sync()
      return screenText(target.session).join('\n').trimEnd()
    },
    /** Opens channels 1 to `count` with shells a, b, c and so on; the last one is shown. */
    openMany: async (count: number): Promise<void> => {
      const started = bank.start()
      await main.answer('a')
      await started
      for (let index = 1; index < count; index += 1) {
        bank.openNew()
        await main.answer('abcdefgh'.charAt(index))
      }
      events.length = 0
    },
    /** Sends output and waits until it is parsed. */
    say: async (id: string, data: string): Promise<void> => {
      main.data(id, data)
      await quiet()
    },
  }
}

describe('start', () => {
  it('CHAN-01 opens a shell of the size of the screen in channel 1', async () => {
    const { bank, main, events, numbers } = setup()
    expect(bank.shown.number).toBe(1)
    expect(bank.shown.state).toBe('starting')
    const started = bank.start()
    expect(main.of('spawn')).toEqual([[40, 6]])
    await main.answer('a')
    await started
    expect(numbers()).toEqual([1])
    expect(bank.shown.state).toBe('running')
    expect(bank.shown.shell).toBe('zsh')
    expect(events).toEqual(['show 1 after none', 'title 1 zsh'])
  })

  it('TERM-11 takes a size that changed before the start', async () => {
    const { bank, main, window } = setup()
    window.cols = 55
    void bank.start()
    expect(main.of('spawn')).toEqual([[55, 6]])
    expect(bank.shown.session.grid.cols).toBe(55)
    await main.answer('a')
    expect(main.of('resize')).toEqual([])
  })

  it('SHELL-06 is over, too, when no shell could be started', async () => {
    const { bank, main, events, screen, quiet } = setup()
    const started = bank.start()
    await main.refuse('No usable shell')
    await started
    await quiet()
    expect(bank.shown.state).toBe('failed')
    expect(bank.shown.fault).toBe(true)
    expect(bank.shown.notice).toBe('No shell could be started: No usable shell. Press any key to close.')
    expect(screen(bank.shown).replaceAll('\n', '')).toContain('No usable shell')
    expect(events).not.toContain('empty 1')
    bank.shown.session.input(' ')
    expect(events).toContain('empty 1')
  })
})

describe('data', () => {
  it('CHAN-01 goes from each channel to its own shell and back', async () => {
    const { bank, main, openMany, channel, screen, quiet } = setup()
    await openMany(3)
    main.data('a', 'for one')
    main.data('c', 'for three')
    channel(2).session.input('x')
    channel(3).session.input('y')
    await quiet()
    expect(main.of('write')).toEqual([['b', 'x'], ['c', 'y']])
    expect(bank.open.map(screen)).toEqual(['for one', '', 'for three'])
  })

  it('CHAN-01 a shell that talks before it is known is heard by its own channel only', async () => {
    const { bank, main, openMany, channel, screen, quiet } = setup()
    await openMany(1)
    bank.openNew()
    bank.openNew()
    main.data('c', 'I am three')
    main.data('b', 'I am two')
    await main.answer('b')
    await main.answer('c')
    await quiet()
    expect(screen(channel(1))).toBe('')
    expect(screen(channel(2))).toBe('I am two')
    expect(screen(channel(3))).toBe('I am three')
  })

  it('IMG-01 passes the pictures first, and all of it is acknowledged', async () => {
    const { main, openMany, say, bank, screen, images, output, channel } = setup()
    await openMany(2)
    const data = 'before <picture of a cat>after'
    await say('b', data)
    await say('a', data)
    for (const shown of bank.open) expect(screen(shown)).toBe('before after')
    expect(images.get(2)?.receive).toHaveBeenCalledWith(data, expect.any(Function))
    expect(main.acknowledged.get('a')).toBe(data.length)
    expect(main.acknowledged.get('b')).toBe(data.length)
    expect(output).toHaveBeenCalledWith(channel(1), data.length)
  })

  it('CHAN-06 parses a flood in the background completely, and answers queries there', async () => {
    const { main, openMany, channel, screen } = setup()
    await openMany(2)
    const line = `${'x'.repeat(30)}\r\n`
    const chunk = line.repeat(1000)
    for (let count = 0; count < 30; count += 1) main.data('a', chunk)
    main.data('a', 'the end\x1b[6n')
    await vi.waitFor(() => { expect(main.acknowledged.get('a')).toBe(30 * chunk.length + 11) })
    expect(screen(channel(1))).toContain('the end')
    expect(main.of('write')).toEqual([['a', '\x1b[6;8R']])
  })

  it('CHAN-06 the shown channel does not wait for a flood in the background', async () => {
    const { main, openMany, parsed, bank } = setup()
    await openMany(2)
    const order: number[] = []
    parsed.mockImplementation(({ number }) => { order.push(number) })
    for (let count = 0; count < 50; count += 1) main.data('a', 'x'.repeat(60_000))
    for (let count = 0; count < 10; count += 1) main.data('b', 'echo')
    await vi.waitFor(() => { expect(order.filter((number) => number === 2)).toHaveLength(10) })
    // It does not take turns with the others either.
    expect(order.lastIndexOf(2)).toBeLessThan(15)
    bank.close(1)
  })
})

describe('opening and showing', () => {
  it('CHAN-02 opens the lowest free number and shows it, up to eight', async () => {
    const { bank, main, openMany, numbers, events } = setup()
    await openMany(3)
    bank.close(2)
    events.length = 0
    expect(bank.openNew()).toBe(true)
    expect(events).toEqual(['show 2 after 3'])
    expect(bank.shown.number).toBe(2)
    for (let count = 3; count < MAX_CHANNELS; count += 1) expect(bank.openNew()).toBe(true)
    expect(numbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    const { shown } = bank
    expect(bank.openNew()).toBe(false)
    expect(bank.shown).toBe(shown)
    expect(main.of('spawn')).toHaveLength(9)
  })

  it('CHAN-02 opens a shell where a free number is chosen', async () => {
    const { bank, main, openMany, numbers } = setup()
    await openMany(1)
    bank.show(6)
    expect(main.of('spawn')).toHaveLength(2)
    expect(bank.shown.number).toBe(6)
    bank.show(1)
    bank.show(6)
    expect(main.of('spawn')).toHaveLength(2)
    expect(numbers()).toEqual([1, 6])
    for (const nonsense of [0, 9, -1, 1.5, Number.NaN]) bank.show(nonsense)
    expect(numbers()).toEqual([1, 6])
  })

  it('SHELL-09 a new channel starts in the folder of the one shown', async () => {
    const { bank, main, say, openMany } = setup()
    await openMany(1)
    expect(bank.shown.folder).toBeNull()
    await say('a', '\x1b]7;file://mac/tmp/a%20b\x07')
    expect(bank.shown.folder).toBe('/tmp/a b')
    bank.openNew()
    await main.answer('b')
    // It has not said where it is.
    bank.openNew()
    await main.answer('c')
    bank.show(1)
    bank.show(7)
    expect(main.folders).toEqual([null, '/tmp/a b', null, '/tmp/a b'])
  })

  it('SCRIPT-02 a new channel starts in the folder that is asked for', async () => {
    const { bank, main, say, openMany } = setup()
    await openMany(1)
    await say('a', '\x1b]7;file://mac/tmp\x07')
    expect(bank.openNew('/src')).toBe(true)
    bank.openNew(null)
    expect(main.folders).toEqual([null, '/src', null])
  })

  it('SHELL-09 a folder on another machine gives the home directory', async () => {
    const { bank, main, say, openMany } = setup()
    await openMany(1)
    await say('a', '\x1b]7;file:///tmp\x07\x1b]7;file://server/srv\x07')
    bank.openNew()
    expect(main.folders).toEqual([null, null])
  })

  it('SHELL-09 a folder is known only once the shell is', async () => {
    const { bank, main } = setup()
    const started = bank.start()
    bank.shown.session.write('\x1b]7;file://mac/tmp\x07')
    await settled()
    expect(bank.shown.folder).toBeNull()
    await main.answer('a')
    await started
    expect(bank.shown.folder).toBe('/tmp')
  })

  it('CHAN-03 steps through the open ones and around', async () => {
    const { bank, openMany, events } = setup()
    await openMany(3)
    bank.close(2)
    events.length = 0
    bank.step(1)
    bank.step(1)
    bank.step(-1)
    expect(events).toEqual(['show 1 after 3', 'show 3 after 1', 'show 1 after 3'])
  })

  it('CHAN-03 does nothing when there is nowhere to go', async () => {
    const { bank, openMany, events, onChange } = setup()
    await openMany(1)
    vi.mocked(onChange).mockClear()
    bank.step(1)
    bank.show(1)
    expect(events).toEqual([])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('CHAN-04 what is typed right after the shortcut reaches the new shell, once it is there', async () => {
    const { bank, main, openMany } = setup()
    await openMany(1)
    bank.openNew()
    bank.shown.session.input('ls\r')
    expect(main.of('write')).toEqual([])
    await main.answer('b')
    expect(main.of('write')).toEqual([['b', 'ls\r']])
  })

  it('CHAN-08 every switch is a change of the lamps', async () => {
    const { bank, openMany, onChange } = setup()
    await openMany(2)
    vi.mocked(onChange).mockClear()
    bank.show(1)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('CHAN-03 leaves no text in composition behind', async () => {
    const { bank, openMany, screen } = setup()
    await openMany(2)
    bank.shown.session.setPreedit('´')
    expect(screen(bank.shown)).toBe('´')
    bank.show(1)
    bank.show(2)
    expect(screen(bank.shown)).toBe('')
  })

  it('CHAN-03 tells programs whether their channel is in front', async () => {
    const { bank, main, openMany, say, channel } = setup()
    await openMany(2)
    await say('a', '\x1b[?1004h')
    await say('b', '\x1b[?1004h')
    bank.show(1)
    expect(main.of('write')).toEqual([['b', '\x1b[O'], ['a', '\x1b[I']])
    channel(2).session.sync()
    expect(channel(2).session.cursor.focused).toBe(false)
  })

  it('CHAN-03 a channel shown in a window without focus does not have it either', async () => {
    const { bank, main, openMany, say, window } = setup()
    await openMany(2)
    await say('a', '\x1b[?1004h')
    window.focused = false
    bank.show(1)
    expect(main.of('write')).toEqual([])
  })
})

describe('resizing', () => {
  it('TERM-11 resizes the shown channel now and the others when they are shown', async () => {
    const { bank, main, openMany, window, channel } = setup()
    await openMany(3)
    for (const cols of [50, 60, 70]) {
      window.cols = cols
      bank.resize({ cols, rows: 6 })
    }
    expect(main.of('resize')).toEqual([['c', 50, 6], ['c', 60, 6], ['c', 70, 6]])
    expect(channel(3).session.grid.cols).toBe(70)
    // Terminal and shell of the others still agree with each other.
    expect(channel(1).session.grid.cols).toBe(40)
    bank.show(1)
    expect(channel(1).session.grid.cols).toBe(70)
    expect(main.of('resize').at(-1)).toEqual(['a', 70, 6])
  })

  it('TERM-11 has the new size before it is announced as shown', async () => {
    const { bank, openMany, window, events } = setup()
    await openMany(2)
    window.rows = 9
    bank.resize({ cols: 40, rows: 9 })
    events.length = 0
    bank.close(2)
    expect(events).toEqual(['show 1 after 2', 'closed 2'])
    expect(bank.shown.session.grid.rows).toBe(9)
  })
})

describe('closing', () => {
  it('CHAN-05 CHAN-09 shows the nearest neighbour, and after 10 s kills the shell and forgets everything about it', async () => {
    const { bank, clock, main, openMany, channel, images, events, numbers, quiet, parsed } = setup()
    await openMany(4)
    bank.show(2)
    const closed = channel(2)
    const dispose = vi.spyOn(closed.session, 'dispose')
    events.length = 0
    bank.close(2)
    expect(events).toEqual(['show 1 after 2', 'closed 2'])
    expect(numbers()).toEqual([1, 3, 4])
    clock.time += UNDO_SECONDS - 0.1
    main.data('b', 'in flight')
    expect(main.of('kill')).toEqual([])
    expect(dispose).not.toHaveBeenCalled()
    clock.time += 0.1
    expect(main.of('kill')).toEqual([['b']])
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(images.get(2)?.dispose).toHaveBeenCalledTimes(1)
    parsed.mockClear()
    main.data('b', 'late')
    main.exit('b', 1)
    closed.session.input('x')
    await quiet()
    expect(parsed).not.toHaveBeenCalled()
    expect(main.of('write')).toEqual([])
    expect(events).toEqual(['show 1 after 2', 'closed 2'])
  })

  it('CHAN-05 leaves the picture alone when a channel in the background is closed', async () => {
    const { bank, openMany, events, numbers } = setup()
    await openMany(3)
    bank.close(1)
    expect(numbers()).toEqual([2, 3])
    expect(events).toEqual(['closed 1'])
  })

  it('CHAN-05 closes a channel whose shell is still starting at once: there is nothing to bring back', async () => {
    const { bank, main, openMany, numbers, events, quiet } = setup()
    await openMany(1)
    bank.openNew()
    bank.shown.session.input('rm x\r')
    bank.close(2)
    main.data('b', 'too late')
    expect(bank.undoClose()).toBe('none')
    expect(main.of('kill')).toEqual([])
    events.length = 0
    await main.answer('b')
    await quiet()
    expect(main.of('kill')).toEqual([['b']])
    expect(main.of('write')).toEqual([])
    expect(numbers()).toEqual([1])
    expect(events).toEqual([])
  })

  it('CHAN-05 closes a channel in the middle of a flood, shown or not, without holding up the others', async () => {
    const { bank, main, openMany, channel, screen, quiet } = setup()
    await openMany(3)
    for (const id of ['b', 'c']) for (let count = 0; count < 8; count += 1) main.data(id, 'x\r\n'.repeat(20_000))
    await settled()
    bank.close(3)
    bank.close(2)
    main.data('a', 'still here')
    await quiet()
    expect(screen(channel(1))).toBe('still here')
  })

  it('CHAN-05 spends no time on what an ended channel has not parsed yet', async () => {
    const { bank, clock, main, openMany, channel, screen, quiet, images } = setup()
    await openMany(3)
    bank.close(1)
    for (let count = 0; count < 8; count += 1) main.data('a', 'x\r\n'.repeat(20_000))
    main.data('b', 'still here')
    clock.time += UNDO_SECONDS
    await quiet()
    expect(images.get(1)?.receive).not.toHaveBeenCalled()
    expect(screen(channel(2))).toBe('still here')
  })

  it('CHAN-05 does not come back when the shell of a closed channel cannot start', async () => {
    const { bank, main, openMany, numbers, events, quiet } = setup()
    await openMany(1)
    bank.openNew()
    bank.close(2)
    events.length = 0
    await main.refuse('no shell')
    await quiet()
    expect(numbers()).toEqual([1])
    expect(events).toEqual([])
  })

  it('CHAN-05 the last one stays on the screen while the monitor goes dark', async () => {
    const { bank, main, openMany, events, numbers, onChange, quiet } = setup()
    await openMany(1)
    const { shown } = bank
    const dispose = vi.spyOn(shown.session, 'dispose')
    main.data('a', '\x1b]0;late\x07\x07\x1b]9;late\x07\x1b]133;C\x07\x1b]133;D;1\x07')
    vi.mocked(onChange).mockClear()
    bank.close(1)
    bank.close(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    await quiet()
    expect(events).toEqual(['empty 0'])
    expect(main.of('kill')).toEqual([['a']])
    expect(bank.shown).toBe(shown)
    expect(numbers()).toEqual([1])
    expect(dispose).not.toHaveBeenCalled()
  })

  it('CHAN-05 nothing opens any more after the last one', async () => {
    const { bank, main, openMany } = setup()
    await openMany(1)
    bank.close(1)
    expect(bank.openNew()).toBe(false)
    bank.show(3)
    bank.step(1)
    expect(bank.shown.number).toBe(1)
    expect(main.of('spawn')).toHaveLength(1)
  })

  it('ignores a channel that is not open', async () => {
    const { bank, main, openMany, events } = setup()
    await openMany(2)
    bank.close(5)
    expect(events).toEqual([])
    expect(main.of('kill')).toEqual([])
  })
})

describe('a closed channel that comes back', () => {
  it('CHAN-09 has its number, its shell and its text, with what has arrived meanwhile', async () => {
    const { bank, main, openMany, channel, screen, say, numbers, events, clock } = setup()
    await openMany(3)
    bank.show(2)
    await say('b', 'before ')
    const closed = channel(2)
    bank.close(2)
    await say('b', 'meanwhile')
    clock.time += UNDO_SECONDS - 1
    events.length = 0
    expect(bank.undoClose()).toBe('done')
    expect(bank.shown).toBe(closed)
    expect(numbers()).toEqual([1, 2, 3])
    expect(events).toEqual(['show 2 after 1'])
    expect(screen(closed)).toBe('before meanwhile')
    clock.time += 60
    closed.session.input('x')
    expect(main.of('write')).toEqual([['b', 'x']])
    expect(main.of('kill')).toEqual([])
    expect(main.of('rest')).toEqual([['b', true], ['b', false]])
  })

  it('CHAN-09 the latest first, then the one before it, then none', async () => {
    const { bank, openMany, numbers } = setup()
    await openMany(4)
    bank.close(2)
    bank.close(4)
    expect(bank.undoClose()).toBe('done')
    expect(bank.shown.number).toBe(4)
    expect(bank.undoClose()).toBe('done')
    expect(bank.shown.number).toBe(2)
    expect(numbers()).toEqual([1, 2, 3, 4])
    expect(bank.undoClose()).toBe('none')
    expect(bank.shown.number).toBe(2)
  })

  it('CHAN-09 takes the lowest free number when its own is in use, and calls under that one', async () => {
    const { bank, main, openMany, numbers, say, channel } = setup()
    await openMany(3)
    bank.close(2)
    bank.openNew()
    await main.answer('d')
    expect(numbers()).toEqual([1, 2, 3])
    expect(bank.undoClose()).toBe('done')
    expect(numbers()).toEqual([1, 2, 3, 4])
    expect(bank.shown.id).toBe('b')
    bank.show(1)
    await say('b', '\x07')
    expect(bank.calling).toEqual([4])
    expect(channel(4).calling).toBe(true)
    expect(channel(2).calling).toBe(false)
  })

  it('PAL-03 knows whether a closed one could come back now', async () => {
    const { bank, main, openMany } = setup()
    await openMany(MAX_CHANNELS)
    expect(bank.canReopen).toBe(false)
    bank.close(5)
    expect(bank.canReopen).toBe(true)
    bank.openNew()
    await main.answer('new')
    expect(bank.canReopen).toBe(false)
  })

  it('CHAN-10 finds no place when all numbers are in use, and goes on waiting', async () => {
    const { bank, main, openMany, numbers, quiet } = setup()
    await openMany(MAX_CHANNELS)
    bank.close(5)
    expect(bank.openNew()).toBe(true)
    await main.answer('new')
    expect(bank.undoClose()).toBe('full')
    expect(bank.shown.id).toBe('new')
    expect(main.of('rest')).toEqual([['e', true]])
    main.exit('b', 0)
    await quiet()
    expect(numbers()).not.toContain(2)
    expect(bank.undoClose()).toBe('done')
    expect(bank.shown).toMatchObject({ number: 2, id: 'e' })
  })

  it('TERM-11 has the size of the window as it is now', async () => {
    const { bank, main, openMany, window, channel } = setup()
    await openMany(2)
    bank.close(2)
    window.cols = 60
    bank.resize({ cols: 60, rows: 6 })
    expect(main.of('resize')).toEqual([['a', 60, 6]])
    bank.undoClose()
    expect(main.of('resize').at(-1)).toEqual(['b', 60, 6])
    expect(channel(2).session.grid.cols).toBe(60)
  })

  it('CHAN-10 raises no calls while it waits, has no lamp, and nobody can turn to it', async () => {
    const { bank, main, openMany, say, clock, events, numbers } = setup()
    await openMany(3)
    await say('b', '\x07')
    expect(bank.calling).toEqual([2])
    bank.close(2)
    events.length = 0
    expect(bank.calling).toEqual([])
    await say('b', '\x07\x1b]9;done\x07')
    expect(bank.calling).toEqual([])
    expect(bank.calls).toBe(1)
    expect(events.filter((event) => event.startsWith('call'))).toEqual([])
    expect(bank.lamps(clock.time, false).lamps[1]).toBe(0)
    bank.step(-1)
    expect(bank.shown.number).toBe(1)
    bank.show(2)
    expect(bank.shown.id).toBeNull()
    expect(main.of('spawn')).toHaveLength(4)
    expect(numbers()).toEqual([1, 2, 3])
  })

  it('CHAN-10 does not come back when its shell has ended by itself', async () => {
    const { bank, main, openMany, channel, clock, quiet, images, events } = setup()
    await openMany(3)
    clock.time += 60
    const dispose = vi.spyOn(channel(2).session, 'dispose')
    bank.close(2)
    events.length = 0
    main.exit('b', 0)
    await quiet()
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(images.get(2)?.dispose).toHaveBeenCalledTimes(1)
    expect(bank.undoClose()).toBe('none')
    expect(events).toEqual([])
  })

  it('CHAN-10 nor when it has failed', async () => {
    const { bank, main, openMany, quiet, images } = setup()
    await openMany(2)
    bank.close(2)
    main.exit('b', 1)
    await quiet()
    expect(images.get(2)?.dispose).toHaveBeenCalledTimes(1)
    expect(bank.undoClose()).toBe('none')
    expect(bank.living).toEqual(bank.open)
  })

  it('CHAN-10 is ended with the last one that is open', async () => {
    const { bank, main, openMany, timers } = setup()
    await openMany(3)
    bank.close(1)
    bank.close(2)
    expect(main.of('kill')).toEqual([])
    bank.close(3)
    expect(main.of('kill').flat().toSorted()).toEqual(['a', 'b', 'c'])
    expect(bank.undoClose()).toBe('none')
    expect(timers.pending).toBe(0)
  })

  it('NFR-09 only so many wait, however many are closed', async () => {
    const { bank, main, openMany } = setup()
    await openMany(MAX_CHANNELS)
    for (let number = 1; number <= MOST_CLOSED + 1; number += 1) bank.close(number)
    expect(main.of('kill')).toEqual([['a']])
    expect(bank.living).toHaveLength(MAX_CHANNELS - 1)
  })

  it('PHOS-01 is among those whose settings are kept up to date', async () => {
    const { bank, openMany, channel } = setup()
    await openMany(2)
    const [one, two] = [channel(1), channel(2)]
    bank.close(1)
    expect(bank.open).toEqual([two])
    expect([...bank.living]).toEqual([two, one])
  })

  it('waits no longer than a test says', async () => {
    const { bank, main, openMany } = setup()
    await openMany(2)
    bank.close(2)
    bank.passTime(UNDO_SECONDS)
    expect(main.of('kill')).toEqual([['b']])
  })
})

describe('channels from before the restart', () => {
  it('APP-17 opens them with their numbers, and starts the one that is shown first', async () => {
    const { bank, main, numbers, events, quiet } = setup({ open: [2, 3, 7], shown: 3 })
    expect(numbers()).toEqual([2, 3, 7])
    expect(bank.shown.number).toBe(3)
    let isThere = false
    void bank.start().then(() => { isThere = true })
    expect(main.remembered).toEqual([3])
    await main.answer('c')
    expect(isThere).toBe(true)
    expect(main.remembered).toEqual([3, 2, 7])
    await main.answer('b')
    await main.answer('g')
    await quiet()
    expect(bank.open.map(({ id }) => id)).toEqual(['b', 'c', 'g'])
    expect(events).toEqual(['show 3 after none', 'title 3 zsh', 'title 2 zsh', 'title 7 zsh'])
    expect(bank.shown.number).toBe(3)
    // Any other is a new one.
    bank.openNew()
    expect(main.remembered.at(-1)).toBeNull()
  })

  it('APP-17 leaves out one that was closed before its turn', async () => {
    const { bank, main, quiet } = setup({ open: [1, 2, 3], shown: 1 })
    void bank.start()
    bank.close(2)
    await main.answer('a')
    await quiet()
    expect(main.remembered).toEqual([1, 3])
  })

  it('APP-17 starts the others, too, when the shell of the first one cannot be started', async () => {
    const { bank, main } = setup({ open: [1, 2], shown: 2 })
    void bank.start()
    await main.refuse('no shell')
    expect(bank.shown.state).toBe('failed')
    expect(main.remembered).toEqual([2, 1])
  })

  it('TERM-11 starts those in the background with the size of the window', async () => {
    const { bank, main, window, channel } = setup({ open: [1, 2], shown: 1 })
    window.cols = 70
    void bank.start()
    await main.answer('a')
    expect(main.of('spawn')).toEqual([[70, 6], [70, 6]])
    expect(channel(2).session.grid.cols).toBe(70)
  })
})

describe('a shell that ends', () => {
  it('CHAN-05 in front: everything it wrote is parsed before the neighbour comes', async () => {
    const { bank, main, openMany, clock, events, channel, quiet } = setup()
    await openMany(2)
    clock.time += 60
    const { session } = channel(2)
    let last = ''
    vi.spyOn(session, 'dispose').mockImplementationOnce(() => {
      session.sync()
      last = screenText(session).join('')
    })
    main.data('b', 'goodbye')
    main.exit('b', 0)
    expect(bank.shown.number).toBe(2)
    await quiet()
    expect(last).toContain('goodbye')
    expect(events).toEqual(['show 1 after 2'])
    expect(main.of('kill')).toEqual([])
  })

  it('CHAN-05 in the background: only its lamp goes out', async () => {
    const { bank, main, openMany, clock, events, numbers, quiet, onChange } = setup()
    await openMany(3)
    clock.time += 60
    vi.mocked(onChange).mockClear()
    main.exit('a', 1)
    await quiet()
    expect(numbers()).toEqual([2, 3])
    expect(events).toEqual([])
    expect(onChange).toHaveBeenCalled()
    expect(bank.lamps(clock.time, false).lamps[0]).toBe(0)
  })

  it('FX-05 as the last one: reports its exit code after all output', async () => {
    const { bank, main, openMany, clock, events, screen, quiet } = setup()
    await openMany(1)
    clock.time += 60
    main.data('a', 'bye')
    main.exit('a', 3)
    expect(events).toEqual([])
    await quiet()
    expect(events).toEqual(['empty 3'])
    expect(screen(bank.shown)).toBe('bye')
    expect(bank.openNew()).toBe(false)
  })

  it('CHAN-05 just before it is shown again: the neighbour stays', async () => {
    const { bank, main, openMany, clock, events, numbers, quiet } = setup()
    await openMany(2)
    clock.time += 60
    // What comes right after a key is parsed at once.
    bank.shown.session.input('\x04')
    bank.show(1)
    main.exit('b', 0)
    events.length = 0
    bank.show(2)
    await quiet()
    expect(numbers()).toEqual([1])
    expect(bank.shown.number).toBe(1)
    expect(events).toEqual(['show 1 after 2'])
  })

  it('CHAN-07 before it is known, with something typed ahead: waits for a key all the same', async () => {
    const { bank, main, events, quiet, onChange } = setup()
    const started = bank.start()
    bank.shown.session.input('ls\r')
    main.exit('a', 1)
    await main.answer('a')
    await started
    await quiet()
    expect(bank.shown.state).toBe('failed')
    expect(onChange).toHaveBeenCalled()
    expect(events).not.toContain('empty 1')
    bank.shown.session.input('q')
    expect(events).toContain('empty 1')
  })

  it('CHAN-07 says why legibly, however the shell has left its terminal', async () => {
    const { bank, main, openMany, screen, quiet, onChange } = setup()
    await openMany(1)
    vi.mocked(onChange).mockClear()
    // Hidden text, line drawing characters, two lines to scroll in, and a title without an end.
    main.data('a', '\x1b[8m\x1b(0\x1b[1;2r\x1b]0;half')
    main.exit('a', 1)
    await quiet()
    expect(screen(bank.shown).replaceAll('\n', '')).toContain('zsh exited with code 1. Press any key to close.')
    expect(bank.shown.session.grid.flags.some((flags) => (flags & CellFlag.Invisible) !== 0)).toBe(false)
    expect(onChange).toHaveBeenCalled()
  })

  it('CHAN-07 what is typed on for a failed channel does not reach the shell of the neighbour', async () => {
    const { bank, main, openMany, clock, events } = setup()
    await openMany(1)
    bank.openNew()
    bank.shown.session.input('r')
    await main.refuse('no more terminals')
    for (const key of ['m', ' ', '*', '\r']) {
      clock.time += 0.2
      bank.shown.session.input(key)
    }
    expect(events.at(-1)).toBe('show 1 after 2')
    expect(main.of('write')).toEqual([])
    // The terminal itself still answers, and after a pause the keys are for this shell.
    bank.shown.session.send('\x1b[0n')
    clock.time += 0.5
    for (const key of ['l', 's']) bank.shown.session.input(key)
    expect(main.of('write')).toEqual([['a', '\x1b[0n'], ['a', 'l'], ['a', 's']])
  })

  it('CHAN-07 nor does it close a neighbour that has failed, too', async () => {
    const { bank, main, openMany, clock, numbers } = setup()
    await openMany(1)
    for (let count = 0; count < 2; count += 1) {
      bank.openNew()
      await main.refuse('no more terminals')
    }
    for (const key of ['l', 's', '\r']) {
      clock.time += 0.2
      bank.shown.session.input(key)
    }
    expect(numbers()).toEqual([1, 2])
    clock.time += 1
    bank.shown.session.input('q')
    expect(numbers()).toEqual([1])
  })

  it('CHAN-04 but a channel chosen after that gets every key', async () => {
    const { bank, main, openMany } = setup()
    await openMany(2)
    bank.openNew()
    await main.refuse('no more terminals')
    bank.shown.session.input('q')
    bank.show(1)
    bank.shown.session.input('x')
    expect(main.of('write')).toEqual([['a', 'x']])
  })

  it('CHAN-07 at once and with an error: says why, and only a key closes the channel', async () => {
    const { bank, main, openMany, clock, events, numbers, channel, screen, quiet } = setup()
    await openMany(3)
    clock.time += 1
    main.data('c', '\x1b[?1004hdyld: missing library\r\n')
    main.exit('c', 1)
    await quiet()
    expect(numbers()).toEqual([1, 2, 3])
    expect(channel(3).state).toBe('failed')
    expect(channel(3).fault).toBe(true)
    expect(channel(3).notice).toBe('zsh exited with code 1. Press any key to close.')
    expect(screen(channel(3))).toContain('dyld: missing library')
    expect(screen(channel(3)).replaceAll('\n', '')).toContain('zsh exited with code 1.')
    // Neither the focus nor a key in another channel counts.
    bank.show(1)
    bank.shown.session.input('x')
    bank.show(3)
    expect(numbers()).toEqual([1, 2, 3])
    events.length = 0
    bank.shown.session.input('q')
    expect(numbers()).toEqual([1, 2])
    expect(events).toEqual(['show 2 after 3'])
    expect(main.of('write')).toEqual([['a', 'x']])
  })

  it('CHAN-07 at once in the only channel: a key ends it all', async () => {
    const { bank, main, openMany, events, quiet } = setup()
    await openMany(1)
    main.exit('a', 127)
    await quiet()
    expect(events).toEqual([])
    bank.shown.session.input('q')
    expect(events).toEqual(['empty 127'])
  })
})

describe('reports', () => {
  it('CHAN-03 come with their channel: title, bell, commands and the fault', async () => {
    const { bank, openMany, say, events, channel } = setup()
    await openMany(2)
    await say('a', '\x1b]0;vim\x07\x07\x1b]133;C\x07\x1b]133;D;2\x07')
    expect(events.filter((event) => !event.startsWith('call'))).toEqual(['title 1 vim', 'bell 1', 'command 1 started', 'command 1 2'])
    expect(channel(1).title).toBe('vim')
    expect(channel(1).fault).toBe(true)
    expect(bank.shown.title).toBe('zsh')
    expect(bank.shown.fault).toBe(false)
    expect(channel(1).isWorking).toBe(false)
    await say('a', '\x1b]0;\x07\x1b]133;C\x07')
    expect(channel(1).title).toBe('zsh')
    expect(channel(1).fault).toBe(false)
    expect([channel(1).isWorking, bank.shown.isWorking]).toEqual([true, false])
  })

  it('CLIP-01 come with their channel, too, when a program copies', async () => {
    const { events, say, openMany } = setup()
    await openMany(2)
    await say('a', '\x1b]52;c;YQ==\x07\x1b]52;c;?\x07')
    await say('b', '\x1b]52;c;Yg==\x07')
    expect(events).toEqual(['copy 1 YQ==', 'copy 2 Yg=='])
  })

  it('a new channel is named like the shells before it until it has a name of its own', async () => {
    const { bank, openMany } = setup()
    await openMany(1)
    bank.openNew()
    expect(bank.shown.title).toBe('zsh')
  })
})

describe('REMOTE-44 what is on the screen of a channel', () => {
  it('may be something else after output and after another size, in the background and while it is closed, too', async () => {
    const { bank, say, touched, openMany, window, clock, quiet, channel } = setup()
    await openMany(3)
    const [first, second, third] = [channel(1), channel(2), channel(3)]
    const taken = (): Channel[] => touched.mock.calls.splice(0).map(([one]) => one)
    taken()
    await say('a', 'x')
    expect(new Set(taken())).toEqual(new Set([first]))
    window.cols = 30
    bank.resize({ cols: 30, rows: 6 })
    expect(new Set(taken())).toEqual(new Set([third]))
    bank.close(2)
    await quiet()
    taken()
    await say('b', 'x')
    expect(new Set(taken())).toEqual(new Set([second]))
    clock.time += UNDO_SECONDS
    await say('b', 'x')
    expect(taken()).toEqual([])
  })
})

describe('calls', () => {
  const NOTIFY = '\x1b]9;done\x07'

  it('CALL-01 a long command in the background calls once, until its channel is seen', async () => {
    const { bank, openMany, say, clock, events, channel, onChange } = setup()
    await openMany(2)
    await say('a', '\x1b]133;C\x07')
    clock.time += 11
    vi.mocked(onChange).mockClear()
    await say('a', '\x1b]133;D;0\x07')
    expect(events).toContain('call 1')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(channel(1).calling).toBe(true)
    expect(bank.calling).toEqual([1])
    expect(bank.calls).toBe(1)
    await say('a', NOTIFY)
    expect(bank.calls).toBe(1)
    bank.seen(clock.time)
    expect(bank.calling).toEqual([1])
    bank.show(1)
    expect(bank.calling).toEqual([1])
    bank.seen(clock.time)
    expect(bank.calling).toEqual([])
    expect(channel(1).calling).toBe(false)
  })

  it('CALL-04 a key in a window without focus answers nothing', async () => {
    const { bank, openMany, say, clock, window, onChange } = setup()
    await openMany(1)
    window.focused = false
    await say('a', '\x07')
    vi.mocked(onChange).mockClear()
    bank.seen(clock.time)
    expect(bank.calling).toEqual([1])
    expect(onChange).not.toHaveBeenCalled()
    window.focused = true
    bank.seen(clock.time)
    expect(bank.calling).toEqual([])
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('CALL-04 is answered after 5 s in view', async () => {
    const { bank, openMany, say, clock, onChange } = setup()
    await openMany(1)
    await say('a', NOTIFY)
    const from = clock.time
    let t = from
    bank.lamps(t, true)
    while (bank.calling.length > 0 && t < from + 20) {
      t = bank.nextChange(t, true)
      vi.mocked(onChange).mockClear()
      bank.lamps(t, true)
    }
    expect(t - from).toBeCloseTo(5)
    expect(bank.shown.calling).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(bank.nextChange(t, true)).toBe(Number.POSITIVE_INFINITY)
  })

  it('CHAN-03 Answer Call goes to the one that waits longest', async () => {
    const { bank, openMany, say } = setup()
    await openMany(4)
    expect(bank.showCalling()).toBe(false)
    await say('c', '\x07')
    await say('a', '\x07')
    expect(bank.calling).toEqual([1, 3])
    expect(bank.showCalling()).toBe(true)
    expect(bank.shown.number).toBe(3)
    bank.seen(200)
    bank.showCalling()
    expect(bank.shown.number).toBe(1)
  })

  it('CHAN-05 a closed channel does not call any more', async () => {
    const { bank, main, openMany, say, onChange, events, quiet } = setup()
    await openMany(3)
    await say('a', '\x07')
    main.data('b', `\x07${NOTIFY}`)
    bank.close(2)
    events.length = 0
    vi.mocked(onChange).mockClear()
    bank.close(1)
    await quiet()
    expect(bank.calling).toEqual([])
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(events).toEqual(['closed 1'])
    expect(bank.calls).toBe(1)
    bank.show(1)
    expect(bank.shown.calling).toBe(false)
  })

  it('CALL-05 none is left once the last shell is gone', async () => {
    const { bank, openMany, say, window } = setup()
    await openMany(1)
    window.focused = false
    await say('a', '\x07')
    bank.close(1)
    expect(bank.calling).toEqual([])
  })
})

describe('lamps CHAN-08', () => {
  it('show what is open, shown and calling, as the same object while nothing changes', async () => {
    const { bank, openMany, say, clock } = setup()
    await openMany(3)
    await say('a', '\x07')
    const first = bank.lamps(clock.time, false)
    expect(first.active).toBe(3)
    expect(first.lamps[0]).toBe(1)
    expect(first.lamps[2]).toBe(1)
    expect(first.lamps[3]).toBe(0)
    expect(bank.lamps(clock.time + 0.1, false)).toBe(first)
    const next = bank.nextChange(clock.time, false)
    expect(next - clock.time).toBeGreaterThan(0.5)
    expect(bank.lamps(next + 0.001, false).lamps[0]).toBe(first.lamps[1])
    expect(bank.nextChange(clock.time, true)).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('progress', () => {
  const report = (text: string): string => `\x1b]9;4;${text}\x07`

  it('TERM-15 is told by the lamp of its channel, without a call', async () => {
    const { bank, openMany, say, clock, channel, events } = setup()
    await openMany(3)
    const dim = bank.lamps(clock.time, false).lamps[0]
    await say('a', report('1;30'))
    expect(events).toEqual(['progress 1'])
    const glowing = bank.lamps(clock.time, false).lamps[0]
    expect(glowing).toBeGreaterThan(dim ?? 1)
    expect(glowing).toBeLessThan(1)
    expect(bank.busy).toEqual([1])
    expect(bank.calling).toEqual([])
    expect(channel(1).progress.at(clock.time)).toEqual({ state: 'value', value: 30 })
    expect(channel(2).progress.at(clock.time)).toBeNull()
  })

  it('TERM-14 the lamps look again when a silent program is given up', async () => {
    const { bank, openMany, say, clock } = setup()
    await openMany(2)
    await say('a', report('3'))
    bank.lamps(clock.time, false)
    const next = bank.nextChange(clock.time, false)
    expect(next).toBe(clock.time + 60)
    bank.lamps(next, false)
    expect(bank.busy).toEqual([])
  })

  it.each([
    ['ends', 0],
    ['fails', 1],
  ])('TERM-14 goes with a shell that %s', async (_, exitCode) => {
    const { bank, main, openMany, say, clock, quiet, events } = setup()
    await openMany(1)
    await say('a', report('1;30'))
    bank.lamps(clock.time, false)
    events.length = 0
    main.exit('a', exitCode)
    await quiet()
    expect(events[0]).toBe('progress 1')
    clock.time += 1
    expect(bank.shown.progress.at(clock.time)).toBeNull()
  })

  it('TERM-14 goes with a channel that is closed', async () => {
    const { bank, openMany, say, clock } = setup()
    await openMany(2)
    await say('b', report('1;30'))
    bank.lamps(clock.time, false)
    bank.close(2)
    clock.time += 1
    bank.lamps(clock.time, false)
    expect(bank.busy).toEqual([])
    expect(bank.nextChange(clock.time, false)).toBe(Infinity)
  })
})
