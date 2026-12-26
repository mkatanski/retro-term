import type { ScriptDeed } from '@shared/scripting'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Channel } from '../channels'
import { createScripted, type Scripted } from './scripted'

type Open = Pick<Channel, 'number' | 'id' | 'title' | 'folder' | 'isWorking'>

describe('SCRIPT-02 what scripts have the page do', () => {
  let log: string[]
  let bank: { open: Open[]; shown: Open }
  let isFull: boolean
  let job: string | null
  let carryOut: Scripted

  const channel = (number: number): Open => ({ number, id: `id ${number}`, title: `title ${number}`, folder: '/tmp', isWorking: number === 3 })
  const told = (number: number, isShown: boolean): object => ({ number, id: `id ${number}`, title: `title ${number}`, folder: '/tmp', isWorking: number === 3, isShown })
  const run = (deed: ScriptDeed): Promise<object> => carryOut({ ticket: 7, deed })

  beforeEach(() => {
    log = []
    isFull = false
    job = null
    const [one, three] = [channel(1), channel(3)]
    bank = { open: [one, three], shown: three }
    carryOut = createScripted({
      bank,
      tuner: {
        openNew: (folder) => {
          log.push(`open ${folder ?? 'where the shown one is'}`)
          if (isFull) return false
          bank.shown = channel(2)
          bank.open = [one, bank.shown, three]
          return true
        },
        show: (number) => { log.push(`show ${number}`) },
      },
      requestClose: ({ number }, isAtWork) => {
        log.push(`close ${number}${isAtWork ? ', at work' : ''}`)
        return Promise.resolve(job)
      },
    })
  })

  it('tells which channels there are, and SCRIPT-04 nothing of their text', async () => {
    expect(await run({ kind: 'list' })).toEqual({ ticket: 7, channels: [told(1, false), told(3, true)] })
  })

  it('opens one, also in a folder', async () => {
    expect(await run({ kind: 'new', folder: '/src' })).toEqual({ ticket: 7, channels: [told(1, false), told(2, true), told(3, false)] })
    await run({ kind: 'new', folder: null })
    expect(log).toEqual(['open /src', 'open where the shown one is'])
  })

  it('says that there is no room', async () => {
    isFull = true
    expect(await run({ kind: 'new', folder: null })).toEqual({ ticket: 7, refusal: 'All channels are in use.' })
  })

  it('shows one that is there, and never opens one instead', async () => {
    await run({ kind: 'show', number: 1 })
    expect(log).toEqual(['show 1'])
    expect(await run({ kind: 'show', number: 2 })).toEqual({ ticket: 7, refusal: 'There is no channel 2.' })
    expect(log).toHaveLength(1)
  })

  it('APP-11 closes one, or says that the user is asked', async () => {
    expect(await run({ kind: 'close', number: 1, isAtWork: false })).toMatchObject({ channels: [{}, {}] })
    job = 'sleep'
    expect(await run({ kind: 'close', number: 3, isAtWork: true })).toEqual({ ticket: 7, refusal: 'sleep is running in channel 3. Retro-Term asks the user whether to close it.' })
    expect(log).toEqual(['close 1', 'close 3, at work'])
  })
})
