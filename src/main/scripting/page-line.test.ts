import type { ScriptAnswer, ScriptRequest } from '@shared/scripting'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPageLine, PATIENCE, type PageLine } from './page-line'
import { ScriptError } from './script-error'

describe('SCRIPT-01 the way to the page', () => {
  let sent: ScriptRequest[]
  let timers: { readonly seconds: number; readonly run: () => void; isOff: boolean }[]
  let line: PageLine

  const answer = (more: Omit<ScriptAnswer, 'ticket'> = { channels: [] }): void => {
    line.answer({ ticket: sent.at(-1)?.ticket ?? -1, ...more } as ScriptAnswer)
  }

  beforeEach(() => {
    sent = []
    timers = []
    line = createPageLine({
      send: (request) => { sent.push(request) },
      later: (run, seconds) => {
        const timer = { seconds, run, isOff: false }
        timers.push(timer)
        return () => { timer.isOff = true }
      },
    })
  })

  it('waits for the page, since a script may be what has started the app', async () => {
    const asked = line.ask({ kind: 'list' })
    expect(sent).toEqual([])
    line.ready()
    expect(sent).toMatchObject([{ deed: { kind: 'list' } }])
    answer({ channels: [] })
    await expect(asked).resolves.toEqual([])
    expect(timers.every(({ isOff }) => isOff)).toBe(true)
  })

  it('hands on what the page refuses', async () => {
    line.ready()
    const asked = line.ask({ kind: 'show', number: 2 })
    answer({ refusal: 'There is no channel 2.' })
    await expect(asked).rejects.toThrow(new ScriptError('failed', 'There is no channel 2.'))
  })

  it('gives up on a page that does not answer, and takes no answer for another question', async () => {
    line.ready()
    const asked = line.ask({ kind: 'list' })
    expect(timers.at(-1)?.seconds).toBe(PATIENCE)
    timers.at(-1)?.run()
    await expect(asked).rejects.toMatchObject({ number: -1712 })
    const next = line.ask({ kind: 'list' })
    line.answer({ ticket: sent[0]?.ticket ?? -1, refusal: 'late' })
    answer({ channels: [] })
    await expect(next).resolves.toEqual([])
  })

  it('gives up at once on a page that is gone, and waits for the next one', async () => {
    line.ready()
    const lost = line.ask({ kind: 'list' })
    line.lost()
    await expect(lost).rejects.toBeInstanceOf(ScriptError)
    const next = line.ask({ kind: 'list' })
    expect(sent).toHaveLength(1)
    line.ready()
    expect(sent).toHaveLength(2)
    answer()
    await expect(next).resolves.toEqual([])
  })
})
