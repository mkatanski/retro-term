import { DEFAULT_BUTTONS } from '@shared/buttons'
import type { PageChannel, ScriptDeed } from '@shared/scripting'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AppleEvent, AppleReply } from '../native/native-addon'
import { EVENTS } from './dictionary'
import { createScriptDesk } from './script-desk'
import { ScriptError } from './script-error'
import { SENDERS } from './fake-apple-events'
import { all, channel, channelId, compare, event, examined, object, property, type } from './testing'

describe('the desk where scripts are answered', () => {
  let log: unknown[]
  let isOn: boolean
  let channels: PageChannel[]
  let refusal: ScriptError | null
  let jobs: string[]
  let isAtPrompt: boolean
  let desk: (event: AppleEvent) => Promise<AppleReply>
  /** Runs before the turn of an event comes. */
  let meanwhile: () => void

  beforeEach(() => {
    log = []
    isOn = true
    refusal = null
    meanwhile = () => undefined
    isAtPrompt = true
    jobs = []
    channels = [
      { number: 1, id: 'one', title: 'zsh', folder: '/tmp', isWorking: false, isShown: false },
      { number: 3, id: 'three', title: 'vim', folder: null, isWorking: false, isShown: true },
    ]
    desk = createScriptDesk({
      isOn: () => isOn,
      about: { name: 'Retro-Term', version: '5.0.0' },
      home: '/Users/someone',
      buttons: () => DEFAULT_BUTTONS,
      ask: (deed: ScriptDeed) => {
        log.push(deed)
        if (deed.kind !== 'list' && refusal !== null) return Promise.reject(refusal)
        return Promise.resolve(channels)
      },
      jobOf: (id) => {
        jobs.push(id)
        return id === 'unknown' ? Promise.reject(new Error('no ps')) : Promise.resolve(id === 'three' ? 'vim' : null)
      },
      isAtPrompt: () => Promise.resolve(isAtPrompt),
      isFolder: (path) => Promise.resolve(path === '/Users/someone/src' || path === '/tmp' || path === '/Users/someone'),
      press: (command) => { log.push(command) },
      turns: (run) => {
        meanwhile()
        return run()
      },
    })
  })

  const deeds = (): unknown[] => log.filter((deed) => !(typeof deed === 'object' && deed !== null && 'kind' in deed && deed.kind === 'list'))
  const failure = (reply: AppleReply): number => ('error' in reply ? reply.error.number : 0)

  it('SCRIPT-01 answers how many channels there are', async () => {
    expect(await desk(event(EVENTS.count, { kocl: type('RTch'), '----': null }))).toEqual({ value: 2 })
    expect(await desk(event(EVENTS.count, { '----': object('RTch', 'test', compare(property('RTbu', examined), '=   ', true)) }))).toEqual({ value: 1 })
  })

  it('SCRIPT-01 answers what a channel is, and looks for programs only when asked about them', async () => {
    expect(await desk(event(EVENTS.get, { '----': property('RTti', channel(all)) }))).toEqual({ value: ['zsh', 'vim'] })
    expect(jobs).toEqual([])
    expect(await desk(event(EVENTS.get, { '----': property('RTbu', channel(all)) }))).toEqual({ value: [false, true] })
    expect(jobs).toEqual(['one', 'three'])
  })

  it('SCRIPT-01 calls a channel busy when nobody can say whether a program runs in it', async () => {
    const one: PageChannel = { number: 1, id: 'unknown', title: 'zsh', folder: null, isWorking: false, isShown: true }
    channels = [one]
    expect(await desk(event(EVENTS.get, { '----': property('RTbu', channel(1)) }))).toEqual({ value: true })
    // The shell itself is at work, and no program is to be seen.
    channels = [{ ...one, id: 'one', isWorking: true }]
    expect(await desk(event(EVENTS.get, { '----': property('RTbu', channel(1)) }))).toEqual({ value: true })
    channels = [{ ...one, id: 'one' }]
    expect(await desk(event(EVENTS.get, { '----': property('RTbu', channel(1)) }))).toEqual({ value: false })
    // It says nothing, but it does not read what is typed.
    isAtPrompt = false
    expect(await desk(event(EVENTS.get, { '----': property('RTbu', channel(1)) }))).toEqual({ value: true })
    // There is no shell.
    channels = [{ ...one, id: null }]
    expect(await desk(event(EVENTS.get, { '----': property('RTbu', channel(1)) }))).toEqual({ value: false })
  })

  it('SCRIPT-01 says whether there is such a channel', async () => {
    expect(await desk(event(EVENTS.exists, { '----': channel(1) }))).toEqual({ value: true })
    expect(await desk(event(EVENTS.exists, { '----': channel(2) }))).toEqual({ value: false })
    expect(await desk(event(EVENTS.exists, { '----': object('RTch', 'test', compare(property('RTti', examined), '=   ', 'nobody')) }))).toEqual({ value: false })
    // A mistake is none of the two.
    expect(failure(await desk(event(EVENTS.exists, { '----': 5 })))).toBe(-1700)
  })

  it('SCRIPT-02 opens a channel and says which', async () => {
    expect(await desk(event(EVENTS.newChannel, { RTfo: '~/src' }))).toEqual({ value: channelId(3) })
    expect(await desk(event(EVENTS.newChannel, { RTfo: '~' }))).toEqual({ value: channelId(3) })
    expect(await desk(event(EVENTS.newChannel))).toEqual({ value: channelId(3) })
    expect(deeds()).toEqual([
      { kind: 'new', folder: '/Users/someone/src' }, { kind: 'new', folder: '/Users/someone' }, { kind: 'new', folder: null },
    ])
    expect(await desk(event(EVENTS.newChannel, { RTfo: '/not/there' }))).toEqual({ error: { number: -1728, message: 'There is no folder /not/there.' } })
    expect(deeds()).toHaveLength(3)
  })

  it('SCRIPT-02 shows and closes the channel that was meant', async () => {
    expect(await desk(event(EVENTS.show, { '----': channel(1) }))).toEqual({ value: null })
    expect(await desk(event(EVENTS.close, { '----': channel(-1) }))).toEqual({ value: null })
    expect(deeds()).toEqual([{ kind: 'show', number: 1 }, { kind: 'close', number: 3, isAtWork: true }])
    expect(await desk(event(EVENTS.show, { '----': channel(2) }))).toEqual({ error: { number: -1728, message: 'There is no channel 2.' } })
    expect(failure(await desk(event(EVENTS.close, { '----': channel(all) })))).toBe(-1728)
    expect(deeds()).toHaveLength(2)
  })

  it('SCRIPT-03 tells the page whether something is at work in the channel that it is to close', async () => {
    await desk(event(EVENTS.close, { '----': channel(1) }))
    isAtPrompt = false
    await desk(event(EVENTS.close, { '----': channel(1) }))
    expect(deeds()).toEqual([{ kind: 'close', number: 1, isAtWork: false }, { kind: 'close', number: 1, isAtWork: true }])
  })

  it('APP-11 SCRIPT-02 tells the script that the user is asked before a job is ended', async () => {
    refusal = new ScriptError('failed', 'VIM is running in channel 3.')
    expect(await desk(event(EVENTS.close, { '----': channel(3) }))).toEqual({ error: { number: -10000, message: 'VIM is running in channel 3.' } })
  })

  it('SCRIPT-02 presses a command by its name', async () => {
    expect(await desk(event(EVENTS.press, { '----': 'Degauss' }))).toEqual({ value: null })
    expect(log).toEqual(['degauss'])
    expect(failure(await desk(event(EVENTS.press, { '----': 'rm -rf' })))).toBe(-1728)
    expect(log).toEqual(['degauss'])
  })

  it('SCRIPT-03 refuses every event while it is off, before it looks at it', async () => {
    isOn = false
    for (const kind of [...Object.values(EVENTS), 'corecrel', 'whatever']) {
      const reply = await desk(event(kind, { '----': channel(1) }))
      expect(reply).toMatchObject({ error: { number: -10004 } })
      expect('error' in reply ? reply.error.message : '').toMatch(/AppleScript is off/)
    }
    expect(log).toEqual([])
    expect(jobs).toEqual([])
  })

  it('SCRIPT-03 turned off, it also refuses what has been waiting for its turn', async () => {
    meanwhile = () => { isOn = false }
    for (const kind of Object.values(EVENTS)) {
      isOn = true
      expect(failure(await desk(event(kind, { '----': channel(1) })))).not.toBe(0)
    }
    expect(log).toEqual([])
  })

  it('SCRIPT-03 API-06 refuses every event of a program in one of the channels', async () => {
    for (const kind of Object.values(EVENTS)) {
      for (const senders of [[SENDERS.inside, SENDERS.inside], [SENDERS.runaway, SENDERS.runaway], [SENDERS.submitted, SENDERS.submitted], []]) {
        expect(failure(await desk(event(kind, { '----': channel(1) }, { senders })))).toBe(-10004)
      }
    }
    expect(log).toEqual([])
  })

  it('SCRIPT-02 makes an error of whatever goes wrong', async () => {
    refusal = null
    desk = createScriptDesk({
      isOn: () => true, about: { name: '', version: '' }, home: '/', buttons: () => DEFAULT_BUTTONS, jobOf: () => Promise.resolve(null), isAtPrompt: () => Promise.resolve(true), isFolder: () => Promise.resolve(true),
      press: () => { throw new Error('something of its own') }, turns: (run) => run(), ask: () => Promise.reject(new Error('of its own')),
    })
    expect(await desk(event(EVENTS.press, { '----': 'Degauss' }))).toEqual({ error: { number: -10000, message: 'Retro-Term could not do it.' } })
    expect(await desk(event(EVENTS.count, { kocl: type('RTch') }))).toEqual({ error: { number: -10000, message: 'Retro-Term could not do it.' } })
  })
})
