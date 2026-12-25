import { describe, expect, it, vi } from 'vitest'
import { createTestSession } from '../terminal/testing'
import { watchCalls } from './watch-calls'

function setup({ callAfter = 10, callPrograms = true, seen = false } = {}) {
  const { session, clock, feed } = createTestSession()
  const settings = { callAfter, callPrograms }
  const state = { seen }
  const onCall = vi.fn<() => void>()
  const watch = watchCalls({ session, now: () => clock.time, settings: () => settings, isSeen: () => state.seen, onCall })
  return { session, clock, feed, settings, state, onCall, watch }
}

const START = '\x1b]133;C\x07'
const END = '\x1b]133;D;0\x07\x1b]133;A\x07'

describe('watchCalls', () => {
  it('CALL-01 calls when a long command ends, with the limit of that moment', async () => {
    const { clock, feed, settings, onCall } = setup()
    await feed(START)
    clock.time += 8
    await feed(END)
    expect(onCall).not.toHaveBeenCalled()
    await feed(START)
    settings.callAfter = 5
    clock.time += 8
    await feed(END)
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('CALL-01 does not call after a full-screen program', async () => {
    const { clock, feed, onCall } = setup()
    await feed(`${START}\x1b[?1049h`)
    clock.time += 300
    await feed(`\x1b[?1049l${END}`)
    expect(onCall).not.toHaveBeenCalled()
  })

  it('CALL-01 goes on calling when a lost connection has left the alternate screen behind', async () => {
    const { clock, feed, onCall } = setup()
    await feed(`${START}\x1b[?1049h`)
    clock.time += 300
    // fish adds parameters to its marks.
    await feed('\x1b]133;D;255\x07\x1b]133;A;click_events=1\x07')
    expect(onCall).not.toHaveBeenCalled()
    await feed(START)
    clock.time += 11
    await feed(END)
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('CALL-01 does not call about a program the user ends', async () => {
    const { session, clock, feed, onCall } = setup()
    await feed(START)
    clock.time += 300
    session.input('\x03')
    await feed(END)
    expect(onCall).not.toHaveBeenCalled()
  })

  it.each([
    ['iTerm2', '\x1b]9;Done\x07'],
    ['urxvt', '\x1b]777;notify;Title;Done\x1b\\'],
    ['kitty', '\x1b]99;i=1:d=0:p=title;Claude\x1b\\\x1b]99;i=1:p=body;Done\x1b\\'],
  ])('CALL-02 calls once for a notification of %s', async (_, sequence) => {
    const { feed, onCall } = setup({ seen: true })
    await feed(sequence)
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('CALL-02 does not call for progress', async () => {
    const { feed, onCall } = setup()
    await feed('\x1b]9;4;1;50\x07\x1b]9;4;0\x07')
    expect(onCall).not.toHaveBeenCalled()
  })

  it('CALL-02 calls for the bell only where the user cannot see it', async () => {
    const { feed, state, onCall } = setup({ seen: true })
    await feed('\x07')
    expect(onCall).not.toHaveBeenCalled()
    state.seen = false
    await feed('\x07')
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('CALL-02 calls when a title goes from busy to idle', async () => {
    const { feed, onCall } = setup({ seen: true })
    await feed('\x1b]0;◐ Fix it\x07\x1b]0;◑ Fix it\x07')
    expect(onCall).not.toHaveBeenCalled()
    await feed('\x1b]0;✳ Fix it\x07')
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('CALL-02 lets no program call when that is turned off, but goes on watching commands', async () => {
    const { clock, feed, onCall } = setup({ callPrograms: false })
    await feed(`${START}\x07\x1b]9;Done\x07\x1b]777;notify;a;b\x07\x1b]99;;x\x07\x1b]0;◐ a\x07\x1b]0;✳ a\x07`)
    expect(onCall).not.toHaveBeenCalled()
    clock.time += 20
    await feed(END)
    expect(onCall).toHaveBeenCalledTimes(1)
  })

  it('leaves the marks of the shell to the session', async () => {
    const { session, feed } = setup()
    const started = vi.fn<() => void>()
    session.onCommandStart(started)
    await feed('\x1b]133;A\x07$ ls\x1b]133;C\x07')
    expect(started).toHaveBeenCalledTimes(1)
  })

  it('CALL-06 puts nothing of a notification on the screen', async () => {
    const { session, feed } = setup()
    await feed('\x1b]9;secret\x07\x1b]777;notify;secret;secret\x07\x1b]99;;secret\x07')
    session.sync()
    expect(session.grid.chars.join('')).toBe('')
  })

  it('ends with its channel', async () => {
    const { session, clock, feed, watch, onCall } = setup()
    await feed(START)
    clock.time += 60
    watch.dispose()
    await feed(`\x07\x1b]9;Done\x07\x1b]0;◐ a\x07\x1b]0;✳ a\x07${END}`)
    session.input('x')
    expect(onCall).not.toHaveBeenCalled()
  })
})
