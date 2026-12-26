import type { DockProgress } from '@shared/ipc'
import { describe, expect, it, vi } from 'vitest'
import { watchProgress } from '../progress'
import { createTestSession } from '../terminal/testing'
import { createDockFeed } from './dock-feed'

const report = (text: string): string => `\x1b]9;4;${text}\x07`

function setup() {
  const sent: DockProgress[] = []
  const timers: { readonly run: () => void; readonly at: number; isOn: boolean }[] = []
  const shells = [createTestSession(), createTestSession()] as const
  const [{ clock }] = shells
  const scene = { shown: 0 as 0 | 1 }
  const later = vi.fn((run: () => void, seconds: number) => {
    const timer = { run, at: clock.time + seconds, isOn: true }
    timers.push(timer)
    return () => { timer.isOn = false }
  })
  const watches = shells.map(({ session }) => watchProgress({ session, now: () => clock.time, onChange: () => { look() } }))
  const look = createDockFeed({
    clock: { now: () => clock.time, later },
    progress: () => {
      const watch = watches[scene.shown]
      if (watch === undefined) throw new Error('No such channel')
      return watch
    },
    send: (progress) => { sent.push(progress) },
  })
  /** Lets time go by, with the timers that end in it. */
  const pass = (seconds: number): void => {
    const end = clock.time + seconds
    for (let due = next(end); due !== undefined; due = next(end)) {
      due.isOn = false
      clock.time = due.at
      due.run()
    }
    clock.time = end
  }
  const next = (end: number) => timers.filter(({ isOn, at }) => isOn && at <= end).sort((one, other) => one.at - other.at)[0]
  return { sent, shells, scene, look, later, pass }
}

describe('createDockFeed TERM-15', () => {
  it('tells main how far the program in the channel shown is, whether or not a frame is drawn', async () => {
    const { sent, shells: [first, second], pass } = setup()
    await first.feed(report('1;30'))
    expect(sent).toEqual([30])
    await second.feed(report('1;99'))
    await first.feed(report('3'))
    pass(1)
    await first.feed(report('0'))
    pass(1)
    expect(sent).toEqual([30, 'unknown', null])
  })

  it('goes with the channel shown', async () => {
    const { sent, shells: [first, second], scene, look } = setup()
    await first.feed(report('1;30'))
    await second.feed(report('1;60'))
    scene.shown = 1
    look()
    expect(sent).toEqual([30, 60])
  })

  it('an error keeps its value, and without one it is as good as unknown', async () => {
    const { sent, shells: [first], pass } = setup()
    await first.feed(report('2;70'))
    pass(1)
    await first.feed(report('0') + report('4'))
    pass(1)
    expect(sent).toEqual([70, null, 'unknown'])
  })

  it('TERM-14 forgets a program that has been silent for too long', async () => {
    const { sent, shells: [first], pass } = setup()
    await first.feed(report('1;30'))
    pass(59)
    expect(sent).toEqual([30])
    pass(1)
    expect(sent).toEqual([30, null])
  })

  it('NFR-09 sends little and sets few timers, whatever the program does', async () => {
    const { sent, shells: [first], later, pass } = setup()
    for (let tenth = 0; tenth < 10; tenth += 1) {
      await first.feed(Array.from({ length: 1000 }, (_, index) => report(`1;${(index + tenth) % 100}`)).join(''))
      pass(0.1)
    }
    pass(1)
    expect(sent.length).toBeLessThanOrEqual(5)
    expect(sent.at(-1)).toBe(8)
    expect(later.mock.calls.length).toBeLessThan(10)
  })
})
