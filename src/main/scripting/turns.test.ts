import { beforeEach, describe, expect, it } from 'vitest'
import { PATIENCE } from './page-line'
import { ScriptError } from './script-error'
import { createTurns, MOST_WAITING, PAUSE, type Turns } from './turns'

describe('NFR-09 SCRIPT-02 events take turns', () => {
  let t: number
  let timers: { readonly at: number; readonly run: () => void }[]
  let log: string[]
  let turns: Turns

  const settle = async (): Promise<void> => { for (let n = 0; n < 20; n += 1) await Promise.resolve() }
  const pass = async (seconds: number): Promise<void> => {
    t += seconds
    const due = timers.filter(({ at }) => at <= t + 1e-9)
    timers = timers.filter((timer) => !due.includes(timer))
    for (const { run } of due) run()
    await settle()
  }
  const deed = (name: string, isDeed = true): Promise<string> => turns(() => {
    log.push(name)
    return Promise.resolve(name)
  }, isDeed)

  beforeEach(() => {
    t = 0
    timers = []
    log = []
    turns = createTurns({ now: () => t, later: (run, seconds) => { timers.push({ at: t + seconds, run }) } })
  })

  it('does one after the other, in order', async () => {
    let end = (): void => undefined
    const first = turns(() => new Promise<void>((resolve) => { end = resolve }), false)
    const second = deed('second', false)
    await settle()
    expect(log).toEqual([])
    end()
    await first
    await expect(second).resolves.toBe('second')
  })

  it('leaves a pause between two that change something, and none before a question', async () => {
    void deed('one')
    void deed('two')
    void deed('a question', false)
    await settle()
    expect(log).toEqual(['one'])
    await pass(PAUSE)
    expect(log).toEqual(['one', 'two', 'a question'])
    await pass(PAUSE)
    void deed('three')
    await settle()
    expect(log.at(-1)).toBe('three')
  })

  it('NFR-08 lets a script change the picture 3 times a second at most, or two channels in turn would flash', async () => {
    const times: number[] = []
    for (let n = 0; n < 20; n += 1) void turns(() => Promise.resolve(times.push(t)), true)
    await settle()
    for (let n = 0; n < 200; n += 1) await pass(0.02)
    expect(times.length).toBeGreaterThan(10)
    expect(Math.max(...times.map((from) => times.filter((time) => time >= from && time < from + 0.99).length))).toBe(3)
  })

  it('NFR-09 does nothing any more for a script that has waited too long', async () => {
    let end = (): void => undefined
    void turns(() => new Promise<void>((resolve) => { end = resolve }), false)
    const old = deed('old')
    await settle()
    await pass(PATIENCE - 1)
    const young = deed('young')
    await pass(1)
    end()
    await expect(old).rejects.toMatchObject({ number: -1712 })
    await expect(young).resolves.toBe('young')
    expect(log).toEqual(['young'])
  })

  it('goes on after one that has failed', async () => {
    const failed = turns(() => Promise.reject(new Error('no')), false)
    const next = deed('next', false)
    await expect(failed).rejects.toThrow('no')
    await expect(next).resolves.toBe('next')
  })

  it('refuses more than can wait, and takes them again later', async () => {
    let end = (): void => undefined
    void turns(() => new Promise<void>((resolve) => { end = resolve }), false)
    const waiting = Array.from({ length: MOST_WAITING }, (_, n) => deed(String(n), false))
    await expect(deed('too many', false)).rejects.toThrow(ScriptError)
    end()
    await Promise.all(waiting)
    expect(log).toHaveLength(MOST_WAITING)
    await expect(deed('again', false)).resolves.toBe('again')
  })
})
