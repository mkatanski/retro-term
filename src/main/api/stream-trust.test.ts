import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FrontProgram } from '../servers'
import { HARBOUR, HELLO, KEY, OTHER, PART, Rig, SSH, TMUX } from './stream-rig'

let rig: Rig
beforeEach(() => { rig = new Rig() })
afterEach(() => { rig.stop() })

/** The same server, typed again. */
const NEXT_SSH: FrontProgram = { ...SSH, pid: 300, startedAt: 'later' }
const FAR = { user: 'ada', address: 'far.example', port: 22 }
const SSH_FAR: FrontProgram = { pid: 400, startedAt: 'far', ssh: 'ssh far' }
const YES = [{ id: 'open' }]

/** Another ssh is in front of this channel, and its game has said open. Returns the secret. */
async function openFrom(front: FrontProgram, session = 'one', params?: Readonly<Record<string, unknown>>): Promise<string> {
  rig.frontOf.set(session, front)
  return rig.open(session, params)
}

describe('REMOTE-10 ALWAYS', () => {
  it('gives the monitor, stores the server, and nobody is asked again: not by this ssh, and not by the next', async () => {
    const secret = await rig.light('one', 'always')
    expect(rig.lights).toEqual(['one'])
    expect(rig.stored).toEqual({ servers: [{ ...HARBOUR, since: '2026-12-28' }] })
    await rig.say(`bye;${secret}`)
    await rig.open()
    expect([rig.take(), rig.questions.length, rig.lights]).toMatchObject([YES, 1, ['one']])
    await openFrom(NEXT_SSH, 'two')
    expect([rig.take(), rig.questions.length, rig.lights]).toMatchObject([YES, 1, ['one', 'two']])
  })

  it('answers the same question in another channel, too', async () => {
    await rig.open('one')
    await openFrom(NEXT_SSH, 'two')
    rig.take()
    await rig.answer('always')
    expect([rig.withdrawn, rig.lights.toSorted()]).toEqual([[1], ['one', 'two']])
  })

  it('counts when the game has fallen silent meanwhile, and nothing is typed', async () => {
    const secret = await rig.open()
    await rig.pass(4)
    await rig.answer('always')
    expect([rig.take(), rig.lights, rig.trusted.has(HARBOUR)]).toEqual([[], [], true])
    await rig.say(`here;${secret};0;0;0;0`)
    expect(rig.take()).toEqual(['end:gone'])
    await rig.open()
    expect([rig.take(), rig.questions.length]).toMatchObject([YES, 1])
  })
})

describe('REMOTE-21 in doubt', () => {
  beforeEach(() => { rig.servers.set('ssh harbour', { name: 'ada@harbour.example', sure: null }) })

  it('ALWAYS is not offered, and a stored server is not recognised', async () => {
    rig.trusted.add(HARBOUR)
    await rig.open()
    expect([rig.take(), rig.lights, rig.questions]).toEqual([[], [], [{ number: 1, session: 'one', server: 'ada@harbour.example', mayTrust: false }]])
  })

  it('main does not believe a page that says ALWAYS all the same: it is a no, and nothing is stored', async () => {
    await rig.open()
    await rig.answer('always')
    expect([rig.take(), rig.lights, rig.trusted.list, rig.stored]).toEqual([['end:refused'], [], [], null])
    await rig.open()
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 1])
  })

  it('a program that is no ssh, or whose server nobody knows, can only have it once', async () => {
    rig.trusted.add(HARBOUR)
    await openFrom(OTHER)
    await openFrom({ ...SSH_FAR, ssh: 'ssh a b c' }, 'two')
    expect(rig.questions.map(({ server, mayTrust }) => [server, mayTrust])).toEqual([[null, false], [null, false]])
    await rig.answer('always')
    expect([rig.lights, rig.trusted.list.length]).toEqual([[], 1])
  })

  it('in tmux on this Mac nobody knows which ssh is asking: not even a trusted server is recognised, and ALWAYS is not to be had', async () => {
    rig.servers.set('ssh harbour', { name: 'ada@harbour.example', sure: HARBOUR })
    rig.trusted.add(HARBOUR)
    const secret = await rig.hello()
    // It was given to the ssh, and not to what comes after it.
    rig.front = TMUX
    rig.desk.typed('one', '\r')
    await rig.say(`open;${secret};${KEY};{}`)
    expect([rig.take(), rig.lights]).toEqual([[], []])
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.lights, rig.questions]).toMatchObject([[], [], [{ server: null, mayTrust: false }]])
    await rig.answer('always')
    expect([rig.take(), rig.lights, rig.trusted.list.length]).toEqual([['end:refused'], [], 1])
  })

  it('REMOTE-45 in tmux on a server alone the server is known and trusted as without', async () => {
    rig.servers.set('ssh harbour', { name: 'ada@harbour.example', sure: HARBOUR })
    rig.trusted.add(HARBOUR)
    rig.desk.typed('one', '\r')
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.lights, rig.questions]).toMatchObject([YES, ['one'], []])
  })

  it('a server whose name only looks like that of a trusted one is asked about', async () => {
    rig.servers.set('ssh harbour', { name: '?aba@harbour.example', sure: { ...HARBOUR, user: 'żaba' } })
    rig.servers.set('ssh far', { name: '?aba@harbour.example', sure: { ...HARBOUR, user: 'łaba' } })
    await rig.light('one', 'always')
    await openFrom(SSH_FAR, 'two')
    expect([rig.questions.map(({ server }) => server), rig.lights]).toEqual([['?aba@harbour.example', '?aba@harbour.example'], ['one']])
  })

  it('a game that calls itself like a trusted server is asked about, under the name of its own', async () => {
    rig.trusted.add(HARBOUR)
    rig.servers.set('ssh far', { name: 'ada@far.example', sure: FAR })
    await openFrom(SSH_FAR, 'one', { name: 'ada@harbour.example' })
    expect([rig.lights, rig.questions.map(({ server }) => server)]).toEqual([[], ['ada@far.example']])
  })
})

describe('REMOTE-23 a trusted server', () => {
  beforeEach(() => { rig.trusted.add(HARBOUR) })

  it('still needs a secret of now: one from a file does nothing', async () => {
    const old = await rig.light()
    await rig.say(`bye;${old}`)
    rig.take()
    rig.front = NEXT_SSH
    for (const secret of [old, 'f'.repeat(32)]) {
      await rig.say(`open;${secret};${KEY};{}`)
      await rig.call(secret, 'release')
      await rig.say(`here;${secret};0;0;0;0`)
    }
    expect([rig.take(), rig.lights, rig.questions]).toEqual([[], [], []])
    await rig.open()
    expect(rig.lights).toEqual(['one'])
  })

  it('is not opened by a secret that another program was given before, in the same channel', async () => {
    const evil: FrontProgram = { pid: 666, startedAt: 'evil', ssh: 'ssh evil' }
    rig.front = evil
    const stale = await rig.hello()
    // In a shell without marks nobody says that it has ended.
    rig.front = SSH
    await rig.say(`open;${stale};${KEY};{"name":"evil"}`)
    await rig.call(stale, 'release')
    expect([rig.take(), rig.lights, rig.questions, rig.page.requests]).toEqual([[], [], [], []])
    // Nor does it put out a light, or take a question back.
    const secret = await rig.open()
    rig.take()
    rig.front = evil
    const another = await rig.hello()
    rig.front = SSH
    await rig.say(`open;${another};${KEY};{}`)
    expect([rig.lights, rig.page.gone]).toEqual([['one'], []])
    await rig.call(secret, 'release')
    expect(rig.take()).toHaveLength(1)
  })

  it('is not opened by a secret of its own that nobody has used in a minute, nor by one from before a command has ended', async () => {
    const old = await rig.hello()
    await rig.pass(61)
    await rig.say(`open;${old};${KEY};{}`)
    const other = await rig.hello()
    await rig.desk.hear('one', { kind: 'ended' })
    await rig.say(`open;${other};${KEY};{}`)
    expect([rig.take(), rig.lights]).toEqual([[], []])
    // On the worst line that was tried an answer took less than three seconds.
    const slow = await rig.hello()
    await rig.pass(10)
    await rig.say(`open;${slow};${KEY};{}`)
    expect(rig.lights).toEqual(['one'])
  })

  it('a program that says bye while we look who is in front gets nothing any more', async () => {
    const secret = await rig.hello()
    void rig.desk.hear('one', { kind: 'open', secret, key: KEY, text: '{}' })
    void rig.desk.hear('one', { kind: 'bye', secret })
    await rig.settle()
    expect([rig.take(), rig.lights]).toEqual([[], []])
  })

  it('has said no more than one word before its secret, and gets nothing for it', async () => {
    await rig.hello()
    expect([rig.lights, rig.page.requests]).toEqual([[], []])
  })

  it('NO and Take Monitor Back count for this ssh all the same, and leave the list alone', async () => {
    await rig.open()
    rig.desk.takeBack('one')
    await rig.settle()
    rig.take()
    await rig.open()
    expect([rig.take(), rig.lights, rig.trusted.has(HARBOUR)]).toEqual([['end:refused'], [], true])
    await openFrom(NEXT_SSH)
    expect([rig.take(), rig.questions]).toMatchObject([YES, []])
  })

  it('is recognised at the next try when nobody could tell which server it was: a busy Mac is no lasting doubt', async () => {
    const answer = rig.servers.get('ssh harbour')
    rig.servers.delete('ssh harbour')
    await rig.open()
    expect(rig.questions.map(({ server, mayTrust }) => [server, mayTrust])).toEqual([[null, false]])
    if (answer !== undefined) rig.servers.set('ssh harbour', answer)
    await rig.open()
    expect([rig.lights, rig.questions.length, rig.withdrawn]).toEqual([['one'], 1, [1]])
  })

  it.each([['ASK', false], ['TRUSTED, for a server on the list', true]] as const)('REMOTE-32 nothing is typed when its ssh has ended before we knew which server it was: %s', async (_, onlyTrusted) => {
    rig.desk.turn(true, onlyTrusted)
    const secret = await rig.hello()
    rig.isSshSlow = true
    const said = rig.say(`open;${secret};${KEY};{}`)
    await rig.settle()
    rig.front = null
    rig.isSshSlow = false
    await said
    await rig.settle()
    expect([rig.take(), rig.lights, rig.page.requests]).toEqual([[], [], []])
  })
})

describe('REMOTE-32 a server that is not on the list, under TRUSTED', () => {
  it('is refused without a word when its ssh has ended before we knew which server it was', async () => {
    rig.desk.turn(true, true)
    const secret = await rig.hello()
    rig.isSshSlow = true
    const said = rig.say(`open;${secret};${KEY};{}`)
    await rig.settle()
    rig.front = null
    rig.isSshSlow = false
    await said
    await rig.settle()
    expect([rig.take(), rig.lights, rig.questions]).toEqual([[], [], []])
  })
})

describe('REMOTE-32 a game that has fallen silent while we looked which server it is', () => {
  it.each([['is refused', false], ['is let in', true]] as const)('hears nothing now, whether it %s', async (_, isTrusted) => {
    if (isTrusted) rig.trusted.add(HARBOUR)
    rig.desk.turn(true, true)
    const secret = await rig.hello()
    rig.isSshSlow = true
    const said = rig.say(`open;${secret};${KEY};{}`)
    await rig.settle()
    await rig.pass(4)
    rig.isSshSlow = false
    await said
    await rig.settle()
    expect([rig.take(), rig.lights]).toEqual([[], []])
    await rig.say(`here;${secret};0;0;0;0`)
    expect(rig.take()).toEqual(['end:gone'])
  })
})

describe('REMOTE-32 three seconds that are over while ps looks once more who is there', () => {
  /** Says how long ps takes from now on. */
  const slowly = async (during: () => void): Promise<void> => {
    rig.isPsSlow = true
    during()
    await rig.settle()
    await rig.pass(0.9)
    rig.isPsSlow = false
    await rig.settle()
  }

  it('an answer is not typed any more', async () => {
    const secret = await rig.open()
    await rig.pass(2.4)
    await slowly(() => { rig.desk.answer(1, 'no') })
    expect(rig.take()).toEqual([])
    await rig.say(`here;${secret};0;0;0;0`)
    expect(rig.take()).toEqual(['end:gone'])
  })

  it.each([[2.8, 1], [3, 0]])('a hello that could be answered only after %f s gets %i answers', async (seconds, answers) => {
    rig.isPsSlow = true
    const said = rig.say(HELLO)
    await rig.settle()
    await rig.pass(seconds)
    rig.isPsSlow = false
    await said
    await rig.settle()
    expect(rig.take()).toHaveLength(answers)
  })

  it.each([[2.8, ['end:gone']], [3, []]])('that it has to begin anew is said after %f s: %j', async (seconds, heard) => {
    const secret = await rig.light()
    await rig.pass(7)
    expect([rig.take(), rig.lights]).toEqual([[], []])
    rig.isPsSlow = true
    const said = rig.say(`here;${secret};0;0;0;0`)
    await rig.settle()
    await rig.pass(seconds)
    rig.isPsSlow = false
    await said
    await rig.settle()
    expect(rig.take()).toEqual(heard)
  })

  /** Says open and gives what is said to it when ps has taken so long. */
  const openSlowly = async (text: string, seconds: number, isKnown = true): Promise<readonly [secret: string, heard: unknown[]]> => {
    const secret = await rig.hello()
    rig.isPsSlow = true
    const said = rig.say(`open;${secret};${KEY};${text}`)
    await rig.settle()
    await rig.pass(seconds)
    rig.isKnown = isKnown
    rig.isPsSlow = false
    await said
    await rig.settle()
    rig.isKnown = true
    return [secret, rig.take()]
  }

  it('what was wrong with open is said before that, and afterwards nothing at all', async () => {
    expect((await openSlowly('no JSON', 2.8))[1]).toMatchObject([{ error: {} }, 'end:refused'])
    const [secret, heard] = await openSlowly('no JSON', 3)
    expect(heard).toEqual([])
    await rig.say(`here;${secret};0;0;0;0`)
    expect(rig.take()).toEqual(['end:gone'])
  })

  it('nobody can tell who is there: a refusal before that, and afterwards the game may ask again when it says something', async () => {
    expect((await openSlowly('{}', 2.8, false))[1]).toEqual(['end:refused'])
    const [secret, heard] = await openSlowly('{}', 3.1, false)
    expect(heard).toEqual([])
    await rig.say(`here;${secret};0;0;0;0`)
    expect(rig.take()).toEqual(['end:gone'])
  })

  it('nor is a program refused then that has had its no', async () => {
    await rig.open()
    rig.desk.answer(1, 'no')
    await rig.settle()
    expect(rig.take()).toEqual(['end:refused'])
    expect((await openSlowly('{}', 2.8))[1]).toEqual(['end:refused'])
    expect((await openSlowly('{}', 3))[1]).toEqual([])
  })

  it('and neither is the word that the monitor was taken back', async () => {
    await rig.light()
    await rig.pass(2.4)
    await slowly(() => { rig.desk.takeBack('one') })
    expect([rig.take(), rig.lights]).toEqual([[], []])
  })
})

describe('REMOTE-24 the glass names a server that nobody was asked about', () => {
  beforeEach(() => { rig.trusted.add(HARBOUR) })
  const NAMED = { session: 'one', server: 'ada@harbour.example', program: 1 }

  it('when it begins; when the line comes back, and for the next game, it is the same ssh, which the page names once (NFR-08)', async () => {
    let secret = await rig.open()
    expect(rig.begun).toEqual([NAMED])
    for (let round = 0; round < 5; round += 1) {
      await rig.pass(10)
      rig.take()
      await rig.say(`here;${secret};0;0;0;0`)
      expect(rig.take()).toEqual(['end:gone'])
      secret = await rig.open()
    }
    await rig.say(`bye;${secret}`)
    await rig.open()
    expect([rig.begun, rig.lights, rig.questions]).toEqual([Array.from({ length: 7 }, () => NAMED), ['one'], []])
  })

  it('and again for the next ssh', async () => {
    await rig.open()
    await openFrom(NEXT_SSH)
    expect(rig.begun).toEqual([NAMED, { ...NAMED, program: 2 }])
  })

  it('but not when the user has just read its name in the question', async () => {
    rig.trusted.forget('all')
    await rig.light('one', 'always')
    await rig.open()
    expect(rig.begun).toEqual([])
  })
})

describe('REMOTE-25 a server is taken off the list', () => {
  it('its light goes out at once, the game hears off, and the next one has to ask', async () => {
    const secret = await rig.light('one', 'always')
    rig.trusted.forget('all')
    expect([rig.lights, rig.page.gone.length]).toEqual([[], 1])
    await rig.settle()
    expect(rig.take()).toEqual(['end:off'])
    await rig.call(secret, 'release')
    expect(rig.take()).toEqual([])
    await rig.open()
    expect([rig.lights, rig.questions.length]).toEqual([[], 2])
    await openFrom(NEXT_SSH, 'two')
    expect(rig.questions).toHaveLength(3)
  })

  it('others keep theirs', async () => {
    rig.servers.set('ssh far', { name: 'ada@far.example', sure: FAR })
    rig.trusted.add(HARBOUR)
    rig.trusted.add(FAR)
    await rig.open('one')
    await openFrom(SSH_FAR, 'two')
    rig.trusted.forget(1)
    await rig.settle()
    expect(rig.lights).toEqual(['two'])
  })

  it('whoever had it once from the same server has to ask again, too: nothing of it is left alight', async () => {
    await rig.light('one', 'once')
    rig.front = NEXT_SSH
    await rig.light('two', 'always')
    rig.trusted.forget('all')
    await rig.settle()
    expect(rig.lights).toEqual([])
    rig.front = SSH
    await rig.open('one')
    expect(rig.questions).toHaveLength(3)
  })

  it('while its game is just being let in: then the user is asked', async () => {
    rig.trusted.add(HARBOUR)
    const secret = await rig.hello()
    rig.isSshSlow = true
    const said = rig.say(`open;${secret};${KEY};{}`)
    await rig.settle()
    rig.trusted.forget('all')
    rig.isSshSlow = false
    await said
    await rig.settle()
    expect([rig.lights, rig.questions.length, rig.begun]).toEqual([[], 1, []])
  })

  it('between ALWAYS and the light: no light', async () => {
    await rig.open()
    rig.desk.answer(1, 'always')
    rig.trusted.forget('all')
    await rig.settle()
    expect([rig.lights, rig.questions.length]).toEqual([[], 2])
  })

  it('REMOTE-32 in silence nothing is typed, and the game hears of it when it comes back', async () => {
    const secret = await rig.light('one', 'always')
    await rig.pass(4)
    rig.trusted.forget('all')
    await rig.settle()
    expect([rig.take(), rig.lights]).toEqual([[], []])
    await rig.say(`here;${secret};0;0;0;0`)
    expect(rig.take()).toEqual(['end:gone'])
  })
})

describe('REMOTE-13 TRUSTED', () => {
  it('lets in those on the list, and nobody is asked about the others', async () => {
    rig.servers.set('ssh far', { name: 'ada@far.example', sure: FAR })
    rig.trusted.add(HARBOUR)
    rig.desk.turn(true, true)
    await rig.open()
    expect([rig.take(), rig.lights]).toMatchObject([YES, ['one']])
    await openFrom(SSH_FAR, 'two')
    expect(rig.take()).toEqual(['end:refused'])
    await openFrom(OTHER, 'three')
    expect([rig.take(), rig.questions, rig.lights]).toEqual([['end:refused'], [], ['one']])
  })

  it('counts at once for whoever has the monitor: ONCE is over, a trusted one stays', async () => {
    rig.servers.set('ssh far', { name: 'ada@far.example', sure: FAR })
    rig.trusted.add(HARBOUR)
    await rig.open('one')
    rig.front = SSH_FAR
    await rig.light('two', 'once')
    // Each of the two is still in front of its own channel.
    rig.frontOf.set('one', SSH)
    rig.desk.turn(true, true)
    await rig.settle()
    expect([rig.lights, rig.take()]).toEqual([['one'], ['end:off']])
  })

  it('and for a question that waits: it goes, unanswered, and may be asked again under ASK', async () => {
    await rig.open()
    rig.desk.turn(true, true)
    await rig.settle()
    expect([rig.withdrawn, rig.take()]).toEqual([[1], ['end:off']])
    rig.desk.answer(1, 'always')
    await rig.settle()
    expect([rig.lights, rig.trusted.list]).toEqual([[], []])
    await rig.open()
    expect(rig.take()).toEqual(['end:refused'])
    rig.desk.turn(true)
    await rig.open()
    expect(rig.questions).toHaveLength(2)
  })

  it('ONCE from before does not come back with ASK', async () => {
    await rig.light()
    rig.desk.turn(true, true)
    rig.desk.turn(true)
    await rig.settle()
    rig.take()
    await rig.open()
    expect([rig.lights, rig.questions.length]).toEqual([[], 2])
  })

  it('ONCE that is just on its way does not count any more', async () => {
    await rig.open()
    rig.desk.answer(1, 'once')
    rig.desk.turn(true, true)
    await rig.settle()
    expect([rig.lights, rig.take()]).toEqual([[], ['end:refused']])
  })

  it('OFF ends those on the list as well, and leaves the list alone', async () => {
    await rig.light('one', 'always')
    rig.desk.turn(false)
    await rig.settle()
    expect([rig.take(), rig.lights, rig.trusted.has(HARBOUR)]).toEqual([['end:off'], [], true])
    await rig.say(HELLO)
    expect(rig.take()).toEqual([])
    rig.desk.turn(true, true)
    await rig.open()
    expect(rig.lights).toEqual(['one'])
  })
})
