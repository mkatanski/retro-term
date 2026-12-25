import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CloseGuard, SYSTEM_ENDS_MS } from './close-guard'

/** Like Electron's: closing emits `close`, and without an objection the window is gone. */
class FakeWindow extends EventEmitter<{ close: [{ preventDefault: () => void }] }> {
  gone = false
  close(): void {
    if (this.gone) throw new Error('Object has been destroyed')
    let isPrevented = false
    this.emit('close', { preventDefault: () => { isPrevented = true } })
    if (!isPrevented) this.gone = true
  }
}

describe('APP-11 CloseGuard', () => {
  let window: FakeWindow
  let guard: CloseGuard
  let jobs: () => Promise<string[]>
  let confirms: boolean
  let now: number
  let log: string[]
  let answers: ((closes: boolean | Error) => void)[]

  beforeEach(() => {
    window = new FakeWindow()
    jobs = () => Promise.resolve(['sleep'])
    confirms = true
    now = 0
    log = []
    answers = []
    guard = new CloseGuard({
      window,
      jobs: () => jobs(),
      confirms: () => confirms,
      present: () => { log.push('present') },
      now: () => now,
      dialog: {
        ask: (named) => {
          log.push(`ask ${named.join(' ')}`)
          return new Promise((resolve, reject) => {
            answers.push((answer) => {
              if (answer instanceof Error) reject(answer)
              else resolve(answer)
            })
          })
        },
      },
    })
  })

  const settle = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve) })

  it('closes without a question when nothing runs', async () => {
    jobs = () => Promise.resolve([])
    window.close()
    await settle()
    expect(window.gone).toBe(true)
    expect(log).toEqual([])
  })

  it('closes at once, without looking, when the setting is off', () => {
    confirms = false
    jobs = vi.fn(() => Promise.resolve(['sleep']))
    window.close()
    expect(window.gone).toBe(true)
    expect(jobs).not.toHaveBeenCalled()
  })

  it('asks in front of the user, and closes on yes', async () => {
    jobs = () => Promise.resolve(['sleep', 'vim'])
    window.close()
    await settle()
    expect(window.gone).toBe(false)
    expect(guard.isAsking).toBe(true)
    expect(log).toEqual(['present', 'ask sleep vim'])
    answers[0]?.(true)
    await settle()
    expect(window.gone).toBe(true)
    expect(guard.isAsking).toBe(false)
  })

  it('stays on no, and asks again the next time', async () => {
    window.close()
    await settle()
    answers[0]?.(false)
    await settle()
    expect(window.gone).toBe(false)
    expect(guard.isAsking).toBe(false)
    window.close()
    await settle()
    expect(log).toEqual(['present', 'ask sleep', 'present', 'ask sleep'])
  })

  it('shows the question that stands, instead of a second one', async () => {
    window.close()
    window.close()
    await settle()
    window.close()
    await settle()
    expect(log).toEqual(['present', 'ask sleep', 'present'])
    expect(window.gone).toBe(false)
  })

  it('closes when it cannot find out what runs, or cannot ask', async () => {
    jobs = () => Promise.reject(new Error('no ps'))
    window.close()
    await settle()
    expect(window.gone).toBe(true)

    window = new FakeWindow()
    const broken = { ask: () => Promise.reject(new Error('no dialog')) }
    new CloseGuard({ window, dialog: broken, jobs: () => Promise.resolve(['sleep']), confirms: () => true, present: () => undefined, now: () => 0 })
    window.close()
    await settle()
    expect(window.gone).toBe(true)
  })

  it('never holds up macOS when it shuts down or the user logs out, even with a question open', async () => {
    window.close()
    await settle()
    guard.systemEnds()
    window.close()
    expect(window.gone).toBe(true)
    answers[0]?.(true)
    await settle()
  })

  it('asks again when the shutdown was called off', async () => {
    guard.systemEnds()
    now += SYSTEM_ENDS_MS
    window.close()
    await settle()
    expect(window.gone).toBe(false)
    expect(guard.isAsking).toBe(true)
  })
})
