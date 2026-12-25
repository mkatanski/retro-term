import type { PtyDataEvent, PtyExitEvent, RetroTermBridge } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import { createSwitchboard, MOST_HELD_CHARS } from './switchboard'
import { createFakeMain, settled } from './testing'

const SIZE = { cols: 80, rows: 24 }

function listen(line: RetroTermBridge['pty']) {
  const heard: string[] = []
  line.onData(({ data }: PtyDataEvent) => { heard.push(data) })
  line.onExit(({ exitCode }: PtyExitEvent) => { heard.push(`exit ${exitCode}`) })
  return heard
}

function setup() {
  const main = createFakeMain()
  const switchboard = createSwitchboard(main.pty)
  const open = () => {
    const line = switchboard.line()
    return { line, heard: listen(line), started: line.spawn(SIZE) }
  }
  return { main, open }
}

describe('createSwitchboard', () => {
  it('CHAN-01 tells each line only about its own shell', async () => {
    const { main, open } = setup()
    const [one, two] = [open(), open()]
    await main.answer('a')
    await main.answer('b')
    main.data('a', 'for one')
    main.data('b', 'for two')
    main.exit('a', 3)
    main.data('b', 'still there')
    expect(one.heard).toEqual(['for one', 'exit 3'])
    expect(two.heard).toEqual(['for two', 'still there'])
  })

  it('listens to main once, however many channels there are', () => {
    const { main, open } = setup()
    for (let channel = 0; channel < 8; channel += 1) open()
    expect(main.listeners).toEqual({ data: 1, exit: 1 })
  })

  it('CHAN-01 keeps what overtakes the answer to spawn for the right shell, in order', async () => {
    const { main, open } = setup()
    const [one, two] = [open(), open()]
    main.data('b', 'b1')
    main.data('a', 'a1')
    main.exit('b', 127)
    main.data('a', 'a2')
    await main.answer('b', 1)
    expect(two.heard).toEqual(['b1', 'exit 127'])
    expect(one.heard).toEqual([])
    await main.answer('a')
    main.data('a', 'a3')
    expect(one.heard).toEqual(['a1', 'a2', 'a3'])
  })

  it('CHAN-05 forgets a killed shell at once, whatever is still on its way', async () => {
    const { main, open } = setup()
    const one = open()
    await main.answer('a')
    one.line.kill('a')
    main.data('a', 'late')
    main.exit('a', 0)
    expect(one.heard).toEqual([])
    expect(main.of('kill')).toEqual([['a']])
  })

  it('NFR-09 keeps nothing of unknown shells once all have an answer', async () => {
    const { main, open } = setup()
    const one = open()
    main.data('stranger', 'x')
    await main.answer('a')
    const two = open()
    await main.answer('stranger')
    expect(two.heard).toEqual([])
    expect(one.heard).toEqual([])
  })

  it('NFR-09 keeps nothing after a refused start', async () => {
    const { main, open } = setup()
    const one = open()
    const refused = expect(one.started).rejects.toThrow('no shell')
    main.data('a', 'x')
    await main.refuse('no shell')
    await refused
    const two = open()
    await main.answer('a')
    expect(two.heard).toEqual([])
  })

  it('NFR-09 keeps only so much while an answer never comes', async () => {
    const { main, open } = setup()
    const one = open()
    const chunk = 'x'.repeat(MOST_HELD_CHARS / 4)
    for (let count = 0; count < 10; count += 1) main.data('a', chunk)
    main.exit('a', 0)
    await main.answer('a')
    await settled()
    expect(one.heard).toHaveLength(5)
    expect(one.heard.at(-1)).toBe('exit 0')
  })

  it('passes everything else on', async () => {
    const { main, open } = setup()
    const { line } = open()
    await main.answer('a')
    line.write('a', 'ls')
    line.resize('a', 9, 8)
    line.ack('a', 7)
    expect(main.calls).toEqual([['spawn', 80, 24], ['write', 'a', 'ls'], ['resize', 'a', 9, 8]])
    expect(main.acknowledged.get('a')).toBe(7)
  })
})
