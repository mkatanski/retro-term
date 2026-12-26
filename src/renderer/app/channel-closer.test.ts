import { beforeEach, describe, expect, it } from 'vitest'
import type { Channel } from '../channels'
import { createChannelCloser, QUESTION_SECONDS, type ChannelCloser } from './channel-closer'

type Shown = Pick<Channel, 'number' | 'id' | 'state' | 'isWorking'>

const channel = (number: number, patch: Partial<Shown> = {}): Shown => ({ number, id: `id ${number}`, state: 'running', isWorking: false, ...patch })

describe('APP-11 createChannelCloser', () => {
  let log: string[]
  let t: number
  let bank: { open: Shown[]; shown: Shown; close: (number: number) => void }
  let confirms: boolean
  let answers: { readonly id: string; readonly resolve: (job: string | null) => void; readonly reject: (error: Error) => void }[]
  let close: () => void
  let request: ChannelCloser['request']

  beforeEach(() => {
    log = []
    t = 100
    confirms = true
    answers = []
    const [one, two] = [channel(1), channel(2)]
    bank = {
      open: [one, two],
      shown: one,
      close: (number) => {
        log.push(`close ${number}`)
        bank.open = bank.open.filter((open) => open.number !== number)
        bank.shown = bank.open[0] ?? bank.shown
      },
    }
    ;({ close, request } = createChannelCloser({
      bank,
      jobOf: (id) => new Promise((resolve, reject) => { answers.push({ id, resolve, reject }) }),
      confirms: () => confirms,
      ask: (text, seconds) => { log.push(`${text} (${seconds} s)`) },
      show: (number) => {
        log.push(`show ${number}`)
        bank.shown = bank.open.find((open) => open.number === number) ?? bank.shown
      },
      now: () => t,
    }))
  })

  const answer = async (job: string | null | Error): Promise<void> => {
    const next = answers.shift()
    if (next === undefined) throw new Error('nobody has asked')
    if (job instanceof Error) next.reject(job)
    else next.resolve(job)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  it('closes at once when nothing runs', async () => {
    close()
    expect(log).toEqual([])
    await answer(null)
    expect(log).toEqual(['close 1'])
  })

  it('asks first when a program runs, and closes when told again in time', async () => {
    close()
    await answer('sleep')
    expect(log).toEqual([`SLEEP IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`])
    t += QUESTION_SECONDS - 0.01
    close()
    expect(log.at(-1)).toBe('close 1')
    expect(answers).toEqual([])
  })

  it('asks again when the answer comes too late, and looks again at what runs', async () => {
    close()
    await answer('sleep')
    t += QUESTION_SECONDS
    close()
    expect(log).toHaveLength(1)
    await answer('vim')
    expect(log.at(-1)).toMatch(/^VIM IS RUNNING/)
  })

  it('takes a yes for the channel it has asked about only', async () => {
    const [, two] = bank.open
    close()
    await answer('sleep')
    if (two !== undefined) bank.shown = two
    close()
    expect(log).toHaveLength(1)
    await answer('htop')
    expect(log.at(-1)).toMatch(/^HTOP/)
    close()
    expect(log.at(-1)).toBe('close 2')
  })

  it('does not take a call for a yes that came before the question', async () => {
    close()
    close()
    expect(answers).toHaveLength(1)
    await answer('sleep')
    expect(log).toHaveLength(1)
    expect(answers).toEqual([])
  })

  it('CHAN-02 closes as many channels as it was called, however fast', async () => {
    close()
    close()
    await answer(null)
    expect(log).toEqual(['close 1'])
    expect(answers.map(({ id }) => id)).toEqual(['id 2'])
    await answer(null)
    expect(log).toEqual(['close 1', 'close 2'])
  })

  it('CHAN-02 leaves the channel alone that the user has turned to before the answer came', async () => {
    const [, two] = bank.open
    if (two === undefined) throw new Error('two channels')
    close()
    close()
    bank.shown = two
    await answer('vim')
    expect(log).toEqual([])
    expect(answers).toEqual([])
    // A call for the new one counts.
    close()
    close()
    await answer(null)
    expect(log).toEqual(['close 2'])
  })

  it('says nothing over another channel, or about one that is gone', async () => {
    const [one, two] = bank.open
    if (one === undefined || two === undefined) throw new Error('two channels')
    close()
    bank.shown = two
    await answer('sleep')
    bank.shown = one
    close()
    bank.open = [two]
    bank.shown = two
    await answer(null)
    expect(log).toEqual([])
  })

  it('closes without a question when the setting is off, or there is no shell to ask about', () => {
    confirms = false
    close()
    confirms = true
    bank.shown = channel(2, { state: 'failed' })
    close()
    bank.shown = channel(3, { id: null, state: 'starting' })
    close()
    expect(log).toEqual(['close 1', 'close 2', 'close 3'])
    expect(answers).toEqual([])
  })

  it('closes when nobody can say what runs', async () => {
    close()
    await answer(new Error('no answer'))
    expect(log).toEqual(['close 1'])
  })

  it('NFR-09 cuts a long name', async () => {
    close()
    await answer('a-very-long-name-of-a-program')
    expect(log[0]).toBe(`A-VERY-LONG-NAME-OF- IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`)
  })

  describe('SCRIPT-02 when a script asks for it', () => {
    const two = (): Shown => bank.open.find(({ number }) => number === 2) ?? channel(2)

    it('closes a channel in which nothing runs, wherever it is', async () => {
      const closed = request(two(), false)
      await answer(null)
      await expect(closed).resolves.toBeNull()
      expect(log).toEqual(['close 2'])
    })

    it('shows the one in which a program runs, and asks the user', async () => {
      const closed = request(two(), false)
      await answer('sleep')
      await expect(closed).resolves.toBe('sleep')
      expect(log).toEqual(['show 2', `SLEEP IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`])
      close()
      expect(log.at(-1)).toBe('close 2')
    })

    it('never takes a second request for the yes of the user', async () => {
      for (let n = 0; n < 5; n += 1) {
        const closed = request(two(), false)
        await answer('sleep')
        await expect(closed).resolves.toBe('sleep')
        t += 1
      }
      expect(log.filter((line) => line.startsWith('close'))).toEqual([])
    })

    it('closes without a question when no shell runs', async () => {
      const failed = channel(2, { state: 'failed' })
      bank.open = [channel(1), failed]
      await expect(request(failed, true)).resolves.toBeNull()
      expect(log).toEqual(['close 2'])
      expect(answers).toEqual([])
    })

    it('SCRIPT-03 asks also when the user wants no questions: that was about closing a channel by hand', async () => {
      confirms = false
      const closed = request(two(), false)
      await answer('sleep')
      await expect(closed).resolves.toBe('sleep')
      expect(log).toEqual(['show 2', `SLEEP IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`])
    })

    it('SCRIPT-03 asks when nobody can say what runs', async () => {
      const closed = request(two(), false)
      await answer(new Error('no answer'))
      await expect(closed).resolves.toBe('a program')
      expect(log).toEqual(['show 2', `A PROGRAM IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`])
    })

    it('SCRIPT-03 asks when the shell says that it is at work, between two programs of a loop for one', async () => {
      const working = channel(2, { isWorking: true })
      bank.open = [channel(1), working]
      const closed = request(working, false)
      await answer(null)
      await expect(closed).resolves.toBe('a program')
      expect(log).toEqual(['show 2', `A PROGRAM IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`])
    })

    it('SCRIPT-03 asks when main has seen that the shell is at work, though neither ps nor the shell says so', async () => {
      const closed = request(two(), true)
      await answer(null)
      await expect(closed).resolves.toBe('a program')
      expect(log).toEqual(['show 2', `A PROGRAM IS RUNNING - AGAIN TO CLOSE (${QUESTION_SECONDS} s)`])
    })

    it('has nothing to do for one that has been closed meanwhile', async () => {
      const closed = request(two(), false)
      bank.open = bank.open.filter(({ number }) => number !== 2)
      await answer('sleep')
      await expect(closed).resolves.toBeNull()
      expect(log).toEqual([])
    })
  })
})
