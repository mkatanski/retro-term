import type { OpenChannels } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import type { Channel } from '../channels'
import { createFakeTimers } from '../channels/testing'
import { createChannelMemory, MEMORY_PAUSE } from './channel-memory'

type Told = Pick<Channel, 'number' | 'id' | 'folder' | 'state'>

const channel = (number: number, folder: string | null = null, state: Channel['state'] = 'running'): Told =>
  ({ number, id: state === 'starting' ? null : `shell ${number}`, folder, state })

function setup(...open: Told[]) {
  const timers = createFakeTimers(100)
  const sent: OpenChannels[] = []
  const bank = { open: open as readonly Told[], shown: open[0] ?? channel(1) }
  const memory = createChannelMemory({ clock: timers, bank: () => bank, remember: (channels) => { sent.push(channels) } })
  return { timers, sent, bank, memory }
}

describe('createChannelMemory', () => {
  it('APP-17 tells number, shell and folder of every channel, and which one is shown', () => {
    const { sent, bank, memory } = setup(channel(1, '/tmp'), channel(4))
    bank.shown = channel(4)
    memory.look()
    expect(sent).toEqual([{ open: [{ number: 1, id: 'shell 1', folder: '/tmp' }, { number: 4, id: 'shell 4', folder: null }], shown: 4 }])
  })

  it('APP-18 tells only what has changed', () => {
    const { sent, bank, memory, timers } = setup(channel(1, '/tmp'))
    for (let round = 0; round < 5; round += 1) {
      memory.look()
      timers.pass(MEMORY_PAUSE)
    }
    expect(sent).toHaveLength(1)
    bank.open = [channel(1, '/usr')]
    memory.look()
    expect(sent.at(-1)?.open[0]?.folder).toBe('/usr')
  })

  it('NFR-09 however often a program moves, main hears of it a few times a second, and of the last one', () => {
    const { sent, bank, memory, timers } = setup(channel(1))
    for (let step = 1; step <= 1000; step += 1) {
      bank.open = [channel(1, `/tmp/${step}`)]
      memory.look()
      timers.pass(0.001)
    }
    timers.pass(MEMORY_PAUSE)
    expect(sent.length).toBeLessThanOrEqual(1 / MEMORY_PAUSE + 2)
    expect(sent.at(-1)?.open[0]?.folder).toBe('/tmp/1000')
  })

  it('APP-17 tells at once what the user has done: the next key may quit the app', () => {
    const { sent, bank, memory } = setup(channel(1), channel(2))
    memory.changed()
    bank.shown = channel(2)
    memory.changed()
    bank.open = [channel(2)]
    memory.changed()
    memory.changed()
    expect(sent.map(({ open, shown }) => [open.length, shown])).toEqual([[2, 1], [2, 2], [1, 2]])
  })

  it('APP-17 waits until all shells are there: after a crash in the middle of a start all are to come back', () => {
    const { sent, bank, memory, timers } = setup(channel(1), channel(2, null, 'starting'))
    memory.look()
    timers.pass(MEMORY_PAUSE)
    expect(sent).toEqual([])
    bank.open = [channel(1), channel(2)]
    memory.look()
    expect(sent.map(({ open }) => open.length)).toEqual([2])
  })

  it('APP-17 leaves out a channel without a shell, and keeps what there was when none has one', () => {
    const { sent, bank, memory, timers } = setup(channel(1), channel(2, null, 'failed'))
    memory.look()
    expect(sent.map(({ open }) => open.map(({ number }) => number))).toEqual([[1]])
    timers.pass(MEMORY_PAUSE)
    bank.open = [channel(2, null, 'failed')]
    memory.look()
    expect(sent).toHaveLength(1)
  })

  it('APP-17 once the user has closed the last one there is nothing to come back, at once and for good', () => {
    const { sent, bank, memory, timers } = setup(channel(1, '/tmp'))
    memory.look()
    bank.open = [channel(1, '/usr')]
    memory.look()
    memory.forget()
    expect(sent.at(-1)).toEqual({ open: [], shown: 1 })
    timers.pass(10)
    memory.look()
    memory.changed()
    expect(sent).toHaveLength(2)
  })
})
