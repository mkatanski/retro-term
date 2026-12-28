import { API_ERRORS, tagOf } from '@shared/api'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FakeWire } from './fake-wire'
import { KEY, OTHER_KEY, OTHER_PART, PART, Rig, SSH, TMUX } from './stream-rig'
import { sealOf } from './stream-secrets'

// Programs in tmux, as main hears of them (docs/PRD-remote.md, 4.5).

let rig: Rig
beforeEach(() => {
  rig = new Rig()
  rig.front = TMUX
  // Somebody has just started the game.
  rig.desk.typed('one', '\r')
})
afterEach(() => { rig.stop() })

const YES = [{ id: 'open' }]
const PREFIX = '\x02'
const find = async (state: 'active' | 'seen' | 'gone', { marks } = PART): Promise<void> => {
  rig.desk.found('one', marks, state)
  await rig.settle()
}
/** A game that has the monitor, and whose marks are there. */
async function shine(part = PART, key = KEY): Promise<string> {
  const secret = await rig.light('one', 'once', part, key)
  await find('active', part)
  return secret
}
const press = (action: 'press' | 'release' = 'press'): void => { rig.service.notify({ client: rig.page.requests.at(-1)?.client ?? 0, event: { name: 'key', key: 1, action } }) }
/** Somebody types a letter into the game, and it says so. */
async function typeInto(secret: string): Promise<void> {
  rig.isReached = true
  rig.desk.typed('one', 'a')
  await rig.here(secret, 1)
}
/** An order to tmux: from now on somebody else gets what is typed. */
function order(...keys: readonly string[]): void {
  rig.isReached = false
  for (const key of keys) rig.desk.typed('one', key)
}
/** It is there, and says so for some seconds. */
async function goOn(secret: string, seconds: number, keys = 0): Promise<void> {
  for (let second = 0; second < seconds; second += 1) {
    await rig.pass(1)
    await rig.here(secret, keys)
  }
}

describe('REMOTE-41 a game in tmux on this Mac', () => {
  it('is asked about without a name and without ALWAYS, and has its part of the screen with the monitor', async () => {
    await rig.open('one', { name: 'game', part: PART })
    expect(rig.questions).toEqual([{ number: 1, session: 'one', server: null, mayTrust: false }])
    await rig.answer('once')
    expect([rig.take(), rig.lights]).toMatchObject([YES, ['one']])
    expect(rig.page.calls).toEqual([{ method: 'hello', name: 'game', part: PART }])
    expect(rig.watch).toEqual({ session: 'one', parts: [PART] })
  })

  it('gets no answer to a hello that knows nothing of tmux, and none without its part', async () => {
    await rig.say(`hello;1;${sealOf(KEY)}`)
    expect(rig.take()).toEqual([])
    const secret = await rig.hello('one', KEY, true)
    await rig.say(`open;${secret};${KEY};{}`)
    expect(rig.take()).toMatchObject([{ id: 'open', error: { code: API_ERRORS.params } }, 'end:refused'])
    expect(rig.questions).toEqual([])
  })

  it('a yes belongs to the game that has asked: another pane, another ssh and the next game are asked about', async () => {
    await shine()
    await rig.open('one', { part: OTHER_PART }, OTHER_KEY)
    expect([rig.questions.length, rig.take(), rig.page.calls.length]).toEqual([2, [], 1])
    // It counts for nobody who only shows the seal of the first one.
    const stolen = await rig.hello('one', KEY, true)
    await rig.say(`open;${stolen};${OTHER_KEY};{"part":null}`)
    expect([rig.questions.length, rig.take()]).toEqual([2, []])
  })

  it('REMOTE-44 its window comes back without a question, and also the game that has had to let go', async () => {
    const secret = await shine()
    await find('gone')
    await rig.pass(5.9)
    expect(rig.lights).toEqual(['one'])
    await rig.pass(0.1)
    expect([rig.lights, rig.take()]).toEqual([[], []])
    expect(rig.watch?.parts).toEqual([PART])
    await rig.pass(30)
    await find('active')
    expect(rig.take()).toEqual([])
    await rig.here(secret)
    expect(rig.take()).toEqual(['end:gone'])
    rig.desk.typed('one', 'a')
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length, rig.lights]).toMatchObject([YES, 1, ['one']])
  })

  it('a new tmux in front is another one: nothing of the old one counts', async () => {
    await rig.say(`bye;${await shine()}`)
    rig.front = { ...TMUX, pid: 300 }
    await rig.open('one', { part: PART })
    expect(rig.questions).toHaveLength(2)
  })

  it('after three questions without a yes nobody there is asked about any more, whatever keys they make', async () => {
    const keys = ['c', 'd', 'e', 'f'].map((digit) => digit.repeat(32))
    for (const key of keys.slice(0, 2)) {
      await rig.open('one', { part: PART }, key)
      await rig.answer('no')
      expect(rig.take()).toEqual(['end:refused'])
      // Whoever was refused stays so.
      await rig.open('one', { part: PART }, key)
      expect(rig.take()).toEqual(['end:refused'])
    }
    expect(rig.questions).toHaveLength(2)
    await rig.say(`bye;${await rig.open('one', { part: PART }, keys[2])}`)
    await rig.open('one', { part: PART }, keys[3])
    expect([rig.questions.length, rig.take()]).toEqual([3, ['end:refused']])
    rig.front = { ...TMUX, startedAt: 'later' }
    await rig.open('one', { part: PART }, keys[3])
    expect(rig.questions).toHaveLength(4)
  })

  it('a neighbour that makes key after key does not make us forget a yes', async () => {
    await rig.say(`bye;${await shine()}`)
    for (let count = 0; count < 40; count += 1) await rig.open('one', { part: PART }, count.toString(16).padStart(32, 'c'))
    const asked = rig.questions.length
    rig.take()
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length]).toMatchObject([YES, asked])
  })

  it('a yes begins the count anew', async () => {
    for (const digit of ['c', 'd', 'e', 'f', '1', '2']) await rig.say(`bye;${await rig.light('one', 'once', PART, digit.repeat(32))}`)
    expect(rig.questions).toHaveLength(6)
  })

  it('REMOTE-13 with TRUSTED nobody in tmux on this Mac gets it, also not who had it', async () => {
    await shine()
    rig.desk.turn(true, true)
    await rig.settle()
    expect([rig.take(), rig.lights]).toEqual([['end:off'], []])
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 1])
  })
})

describe('REMOTE-43 a secret that went to somebody else', () => {
  it('opens nothing without the key, and does not disturb the game', async () => {
    await rig.say(`hello;1;${sealOf(KEY)};tmux`)
    const [{ tag, said } = { tag: '', said: '' }] = rig.takeTagged()
    expect(tag).toBe(tagOf(sealOf(KEY)))
    const given = String(said).replace('hi:1:', '')
    for (const secret of [given, 'f'.repeat(32)]) for (const key of [OTHER_KEY, given, sealOf(KEY)]) await rig.say(`open;${secret};${key};{"part":null}`)
    await rig.call(given, 'monitor.get')
    expect([rig.questions, rig.take(), rig.page.requests]).toEqual([[], [], []])
  })

  it('the same in tmux on a server that is trusted', async () => {
    rig.front = SSH
    rig.trusted.add({ user: 'ada', address: 'harbour.example', port: 22 })
    const stolen = await rig.hello('one', KEY, true)
    await rig.say(`open;${stolen};${OTHER_KEY};{"part":null}`)
    expect([rig.lights, rig.questions, rig.take()]).toEqual([[], [], []])
  })
})

describe('REMOTE-43 answers only while the pane is active', () => {
  it('a key of the monitor types nothing while the shell beside it is active, and is not made up for later', async () => {
    const secret = await shine()
    press()
    press('release')
    expect(rig.take()).toHaveLength(2)
    await find('seen')
    press()
    press('release')
    await rig.call(secret, 'monitor.get')
    await rig.pass(1)
    expect(rig.take()).toEqual([])
    await find('active')
    expect(rig.take()).toMatchObject([{ id: 1, result: {} }])
  })

  it('from the first key of an order to tmux on nothing is said until its effect can be seen', async () => {
    const secret = await shine()
    order(PREFIX)
    await rig.call(secret, 'monitor.get')
    press()
    expect(rig.take()).toEqual([])
    rig.desk.typed('one', '\x1b[C')
    await find('seen')
    await rig.pass(1)
    await rig.here(secret)
    expect(rig.take()).toEqual([])
  })

  it('a key of the monitor that is pressed while the game prints a line gets there all the same', async () => {
    await shine()
    await find('gone')
    press()
    press('release')
    expect(rig.take()).toEqual([])
    await rig.pass(0.03)
    await find('active')
    expect(rig.take()).toHaveLength(2)
  })

  it('goes on at once when the game has got the key that might have been an order, and never into a prefix, a menu or a popup', async () => {
    const secret = await shine()
    rig.desk.typed('one', '\x1b')
    press()
    press('release')
    expect(rig.take()).toEqual([])
    await rig.here(secret, 0, 1)
    expect(rig.take()).toMatchObject([{ params: { action: 'press' } }, { params: { action: 'release' } }])
    // Ctrl+B waits for its key, Ctrl+B > opens a menu, and the marks are there all the while.
    for (const key of [PREFIX, '>', 'j', 'j']) {
      rig.desk.typed('one', key)
      await rig.call(secret, 'monitor.get')
      await goOn(secret, 3)
      expect(rig.take()).toEqual([])
    }
    rig.desk.typed('one', 'q')
    await rig.pass(1)
    await typeInto(secret)
    expect(rig.take()).toHaveLength(4)
  })

  it('an answer of the user that comes while another pane is active is not typed there, and counts when the game is back', async () => {
    const secret = await rig.open('one', { part: PART })
    order(PREFIX, 'o')
    await rig.pass(1)
    await rig.answer('once')
    await rig.pass(1)
    expect(rig.take()).toEqual([])
    // In tmux it says open until it has an answer.
    await rig.say(`open;${secret};${KEY};${JSON.stringify({ part: PART })}`)
    expect(rig.take()).toEqual([])
    await typeInto(secret)
    expect(rig.take()).toMatchObject(YES)
    expect(rig.lights).toEqual(['one'])
  })

  it('the same with a no', async () => {
    const secret = await rig.open('one', { part: PART })
    order(PREFIX, 'o')
    await rig.pass(1)
    await rig.answer('no')
    expect(rig.take()).toEqual([])
    await typeInto(secret)
    expect(rig.take()).toEqual(['end:gone'])
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 1])
  })

  it('does not answer a hello when the user has just given an order to tmux', async () => {
    order(PREFIX)
    await rig.pass(0.1)
    await rig.say(`hello;1;${sealOf(KEY)};tmux`)
    expect(rig.take()).toEqual([])
    // It still waits for its key.
    await rig.pass(1)
    await rig.say(`hello;1;${sealOf(KEY)};tmux`)
    expect(rig.take()).toEqual([])
    rig.desk.typed('one', 'z')
    await rig.pass(1)
    await rig.say(`hello;1;${sealOf(KEY)};tmux`)
    expect(rig.take()).toHaveLength(1)
  })

  it('the question goes with its pane: it is not there while another one is active, and comes back only by a hi that has got there', async () => {
    const secret = await rig.open('one', { part: PART })
    order(PREFIX, 'o')
    await goOn(secret, 2)
    expect(rig.withdrawn).toEqual([1])
    await goOn(secret, 20)
    expect([rig.questions.length, rig.take()]).toEqual([1, []])
    // That somebody types into it is only what it says.
    await typeInto(secret)
    expect([rig.questions.length, rig.take()]).toEqual([1, ['end:gone']])
    await rig.open('one', { part: PART })
    expect(rig.questions).toEqual([rig.questions[0], { ...rig.questions[0], number: 2 }])
    await rig.answer('once')
    expect([rig.take(), rig.lights]).toMatchObject([YES, ['one']])
  })

  it('a program that only says that it is active keeps its question for no longer than a receipt takes', async () => {
    const secret = await rig.open('one', { part: PART })
    order(PREFIX, 'o')
    for (let count = 0; count < 200; count += 1) {
      await rig.pass(0.1)
      await rig.say(`here;${secret};0;${count};${count};0`)
      if (count === 40) expect([rig.questions.length, rig.withdrawn]).toEqual([1, [1]])
    }
    // Nothing but a few empty lines, ever more rarely.
    expect(rig.take()).toEqual([])
    expect(rig.tries).toBeLessThan(5)
    expect(rig.questions).toHaveLength(1)
  })

  it('an honest one keeps it when Esc is typed into it, however often', async () => {
    const secret = await rig.open('one', { part: PART })
    for (let count = 0; count < 20; count += 1) {
      rig.desk.typed('one', '\x1b')
      await rig.pass(0.1)
      await rig.here(secret, 0, 1)
      await rig.pass(0.9)
      await rig.here(secret)
    }
    expect([rig.questions.length, rig.withdrawn]).toEqual([1, []])
  })

  it('REMOTE-14 REMOTE-13 it is asked again as often as any other, and not at all when the user wants to be asked about nobody', async () => {
    const leave = async (secret: string): Promise<void> => {
      order(PREFIX, 'o')
      await goOn(secret, 3)
      await typeInto(secret)
      rig.take()
    }
    await leave(await rig.open('one', { part: PART }))
    rig.desk.turn(true, true)
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 1])
    rig.desk.turn(true, false)
    for (let count = 0; count < 2; count += 1) await leave(await rig.open('one', { part: PART }))
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length]).toEqual([['end:refused'], 3])
    // That was one game. Another one in this tmux is still asked about.
    await rig.open('one', { part: OTHER_PART }, OTHER_KEY)
    expect(rig.questions).toHaveLength(4)
  })

  it('an open that comes from a pane which the user has left takes the place of no other question', async () => {
    // Its hi has come while it was active, and it keeps that for later.
    const late = await rig.hello('one', OTHER_KEY, true)
    order(PREFIX, 'o')
    await rig.pass(1)
    await rig.open('one', { part: PART })
    await rig.say(`open;${late};${OTHER_KEY};${JSON.stringify({ part: OTHER_PART })}`)
    expect([rig.questions.length, rig.withdrawn]).toEqual([1, []])
    await rig.answer('once')
    expect([rig.take(), rig.page.calls]).toMatchObject([YES, [{ method: 'hello', part: PART }]])
  })

  it('REMOTE-16 taken back while another pane is active, the word waits', async () => {
    const secret = await shine()
    await find('seen')
    rig.desk.takeBack('one')
    await rig.settle()
    expect([rig.take(), rig.lights]).toEqual([[], []])
    await find('active')
    await rig.here(secret)
    expect(rig.take()).toEqual(['end:gone'])
  })
})

describe('REMOTE-42 without UTF-8 there are no marks', () => {
  it('and the rest works: keys arrive for as long as nobody gives an order to tmux, and then once somebody types into the game', async () => {
    const secret = await rig.light('one', 'once', PART)
    await find('gone')
    await goOn(secret, 20)
    press()
    expect([rig.take().length, rig.lights]).toEqual([1, ['one']])
    order(PREFIX, 'o')
    await goOn(secret, 2)
    press()
    expect(rig.take()).toEqual([])
    await typeInto(secret)
    press()
    expect(rig.take()).toHaveLength(1)
  })
})

describe('REMOTE-44 another window of tmux', () => {
  it('with allow-passthrough all the game is still heard, and its light is given back after 6 s all the same', async () => {
    const secret = await shine()
    await find('gone')
    await goOn(secret, 5)
    expect(rig.lights).toEqual(['one'])
    await goOn(secret, 1)
    expect(rig.lights).toEqual([])
    await goOn(secret, 20)
    expect(rig.take()).toEqual([])
    await find('active')
    // It was heard a moment ago, so nobody has to wait for its next word.
    expect(rig.take()).toEqual(['end:gone'])
  })

  it.each([[1.5, ['end:gone']], [2, []]])('REMOTE-32 but not after three seconds, and those before its window came back count: ps takes %f s, and what is said is %j', async (seconds, heard) => {
    const secret = await shine()
    await find('gone')
    await goOn(secret, 20)
    await rig.pass(1.2)
    rig.isPsSlow = true
    await find('active')
    await rig.pass(seconds)
    rig.isPsSlow = false
    await rig.settle()
    expect(rig.take()).toEqual(heard)
  })

  it('a window that is back in time has the light all the while', async () => {
    const secret = await shine()
    await find('gone')
    await goOn(secret, 5)
    await find('active')
    await goOn(secret, 10)
    expect([rig.lights, rig.page.gone]).toEqual([['one'], []])
  })
})

describe('REMOTE-44 a light that has to begin anew after a key that might have been an order', () => {
  const hello = `hello;1;${sealOf(KEY)};tmux`

  it.each([['Esc', '\x1b'], ['Ctrl+C', '\x03'], ['F1', '\x1bOP'], ['a letter', 'w']])('comes back when the last key was %s, which the game has got', async (_, key) => {
    const secret = await shine()
    rig.desk.typed('one', key)
    await rig.pass(0.1)
    await rig.here(secret, key === 'w' ? 1 : 0, key === 'w' ? 0 : 1)
    await rig.desk.hear('one', { kind: 'gap', secret })
    expect(rig.take()).toEqual(['end:gone'])
    await rig.say(hello)
    expect(rig.take()).toHaveLength(1)
  })

  it('also when that key was typed while the line was dead', async () => {
    const secret = await shine()
    await rig.pass(3)
    rig.desk.typed('one', '\x1b')
    await rig.pass(7)
    expect(rig.lights).toEqual([])
    await rig.here(secret, 0, 1)
    expect(rig.take()).toEqual(['end:gone'])
    await rig.say(hello)
    expect(rig.take()).toHaveLength(1)
  })
})

describe('two programs side by side in tmux', () => {
  it('REMOTE-10 one that only asks takes nothing from the one that has the monitor', async () => {
    const first = await shine()
    const second = await rig.open('one', { part: OTHER_PART }, OTHER_KEY)
    expect([rig.questions.length, rig.lights, rig.page.gone]).toEqual([2, ['one'], []])
    await find('seen', PART)
    await find('active', OTHER_PART)
    for (let count = 0; count < 10; count += 1) {
      await rig.pass(1)
      await rig.here(first)
      await typeInto(second)
    }
    expect([rig.lights, rig.page.gone, rig.withdrawn]).toEqual([['one'], [], []])
    await rig.answer('no')
    expect([rig.take(), rig.lights, rig.page.gone]).toEqual([['end:refused'], ['one'], []])
    await rig.call(first, 'release')
    expect(rig.page.calls.at(-1)).toEqual({ method: 'release' })
  })

  it('each of the two is given up by itself when it falls silent', async () => {
    const first = await shine()
    const second = await rig.open('one', { part: OTHER_PART }, OTHER_KEY)
    await goOn(second, 7)
    expect([rig.lights, rig.withdrawn]).toEqual([[], []])
    await rig.answer('once')
    expect(rig.lights).toEqual(['one'])
    const third = await rig.open('one', { part: PART }, 'c'.repeat(32))
    await goOn(second, 7)
    expect([rig.lights, rig.withdrawn.length]).toEqual([['one'], 1])
    expect([first, second, third].map((secret) => secret.length)).toEqual([32, 32, 32])
  })

  it('switched off, both of them hear of it or will', async () => {
    await shine()
    await rig.open('one', { part: OTHER_PART }, OTHER_KEY)
    rig.desk.turn(false)
    await rig.settle()
    expect([rig.lights, rig.withdrawn.length]).toEqual([[], 1])
  })

  it('the last that was let in has the monitor, and it goes with the pane from then on, without a question', async () => {
    const first = await shine()
    const second = await rig.light('one', 'once', OTHER_PART, OTHER_KEY)
    expect(rig.page.gone).toHaveLength(1)
    await find('seen', PART)
    await find('active', OTHER_PART)
    await rig.here(first)
    expect([rig.take(), rig.lights]).toEqual([[], ['one']])
    await find('seen', OTHER_PART)
    await find('active', PART)
    await rig.here(second)
    await rig.here(first)
    expect(rig.takeTagged()).toEqual([{ tag: tagOf(sealOf(KEY)), said: 'end:gone' }])
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length, rig.page.gone.length]).toMatchObject([YES, 2, 2])
  })
})

describe('what tmux has lost', () => {
  it('begins anew when a call is missing, and keeps its light until then', async () => {
    const secret = await shine()
    await rig.desk.hear('one', { kind: 'gap', secret })
    expect([rig.take(), rig.lights]).toEqual([['end:gone'], ['one']])
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.lights, rig.page.gone.length, rig.questions.length]).toMatchObject([YES, ['one'], 1, 1])
  })

  it('is told of it once its pane is active', async () => {
    const secret = await shine()
    await find('seen')
    await rig.desk.hear('one', { kind: 'gap', secret })
    expect(rig.take()).toEqual([])
    await find('active')
    expect(rig.take()).toEqual(['end:gone'])
    await rig.here(secret)
    expect(rig.take()).toEqual([])
  })

  it('lets a game begin anew that has not got the answer to open, for that is an old one by now', async () => {
    const secret = await rig.light('one', 'once', PART)
    const open = `open;${secret};${KEY};${JSON.stringify({ part: PART })}`
    await rig.say(open)
    expect(rig.take()).toEqual([])
    await rig.pass(1.4)
    await rig.say(open)
    await rig.say(open)
    expect(rig.take()).toEqual(['end:gone'])
    await rig.open('one', { part: PART })
    expect([rig.take(), rig.questions.length]).toMatchObject([YES, 1])
  })

  it('an open that is said again while the user thinks is no second question', async () => {
    const secret = await rig.open('one', { part: PART })
    for (let second = 0; second < 20; second += 1) {
      await rig.pass(1)
      await rig.say(`open;${secret};${KEY};${JSON.stringify({ part: PART })}`)
    }
    expect([rig.questions.length, rig.withdrawn]).toEqual([1, []])
    await rig.answer('once')
    expect(rig.lights).toEqual(['one'])
  })
})

describe('REMOTE-43 a program that means no good', () => {
  it('types into its neighbour only a few times when it says hello from a pane that is not active', async () => {
    let answers = 0
    for (let second = 0; second < 600; second += 1) {
      rig.desk.typed('one', 'a')
      await rig.say(`hello;1;${sealOf(KEY)};tmux`)
      answers += rig.take().length
      await rig.pass(1)
    }
    expect(answers).toBeLessThan(12)
    // Whoever makes use of one is not kept waiting.
    await rig.pass(300)
    rig.desk.typed('one', 'a')
    await rig.open('one', { part: PART })
    expect(rig.questions).toHaveLength(1)
    await rig.say(`hello;1;${sealOf(KEY)};tmux`)
    expect(rig.take()).toHaveLength(1)
  })

  it('that lies about what was typed gets a few empty lines, for it cannot know their receipts', async () => {
    const secret = await rig.light('one', 'once', PART)
    order(PREFIX, 'o')
    await rig.pass(1)
    for (let count = 0; count < 600; count += 1) {
      await rig.say(`here;${secret};0;${count};${count};${count.toString(16).padStart(8, 'f')}`)
      await rig.call(secret, 'monitor.get')
      await rig.pass(0.1)
    }
    expect(rig.take()).toEqual([])
    expect(rig.tries).toBeLessThan(6)
  })

  it('names the call for its part in another way: it is followed all the same', async () => {
    const secret = await shine()
    await rig.say(`call;${secret};1;{"jsonrpc":"2.0","method":"part\\u002eset","params":${JSON.stringify(OTHER_PART)}}`)
    expect(rig.page.calls.at(-1)).toEqual({ method: 'part.set', part: OTHER_PART })
    expect(rig.watch?.parts).toEqual([OTHER_PART])
  })

  it('two that open at the same time: the one that comes too late hears that it has to begin anew', async () => {
    const [mine, theirs] = [await rig.hello('one', KEY, true), await rig.hello('one', OTHER_KEY, true)]
    rig.isPsSlow = true
    void rig.say(`open;${mine};${KEY};${JSON.stringify({ part: PART })}`)
    void rig.say(`open;${theirs};${OTHER_KEY};${JSON.stringify({ part: OTHER_PART })}`)
    await rig.settle()
    rig.isPsSlow = false
    await rig.settle()
    await rig.settle()
    expect(rig.questions).toHaveLength(1)
    await typeInto(mine)
    expect(rig.takeTagged()).toEqual([{ tag: tagOf(sealOf(KEY)), said: 'end:gone' }])
  })
})

describe('a game beside the pane in which the user works', () => {
  it('keeps its light however much it asks, and begins anew when it could not be told all of the answers', async () => {
    const secret = await shine()
    await find('seen')
    for (let second = 0; second < 600; second += 1) {
      for (let count = 0; count < 25; count += 1) await rig.call(secret, 'monitor.get')
      await rig.pass(1)
      await rig.here(secret)
    }
    expect([rig.lights, rig.page.gone, rig.take()]).toEqual([['one'], [], []])
    await find('active')
    expect(rig.take().at(-1)).toBe('end:gone')
  }, 20_000)
})

describe('two terminals on one tmux', () => {
  it('REMOTE-03 a hi that waits is not said when the program has gone meanwhile', async () => {
    rig.frontOf.set('two', TMUX)
    await rig.say(`hello;1;${sealOf(KEY)};tmux`, 'two')
    rig.frontOf.set('two', null)
    await rig.pass(1)
    expect(rig.take()).toEqual([])
  })

  it('the one that is used answers at once, the other a moment later, and only one has the secret', async () => {
    rig.frontOf.set('two', TMUX)
    const hello = `hello;1;${sealOf(KEY)};tmux`
    await rig.say(hello, 'two')
    expect(rig.take()).toEqual([])
    const secret = await rig.hello('one', KEY, true)
    await rig.pass(0.4)
    expect(rig.take()).toHaveLength(1)
    const open = `open;${secret};${KEY};${JSON.stringify({ part: PART })}`
    await rig.say(open, 'two')
    await rig.say(open, 'one')
    expect(rig.questions.map(({ session }) => session)).toEqual(['one'])
    await rig.answer('once')
    await rig.here(secret, 0, 0, 'two')
    expect([rig.take(), rig.lights]).toMatchObject([YES, ['one']])
  })
})

describe('REMOTE-42 the size of the pane', () => {
  it('is followed, so that the page is asked about it as it is', async () => {
    const secret = await shine()
    const part = { ...PART, cols: 20 }
    await rig.call(secret, 'part.set', part)
    expect(rig.watch?.parts).toEqual([part])
    expect(rig.page.calls.at(-1)).toEqual({ method: 'part.set', part })
    // With every size it makes new marks, for tmux may have left the old ones anywhere.
    await rig.call(secret, 'part.set', OTHER_PART)
    expect(rig.watch?.parts).toEqual([OTHER_PART])
    await find('gone', PART)
    press()
    expect(rig.take()).toMatchObject([{ id: 1 }, { id: 1 }, { method: 'key' }])
    await find('seen', OTHER_PART)
    press()
    expect(rig.take()).toEqual([])
    await rig.say(`bye;${secret}`)
    expect(rig.watch?.parts).toEqual([])
  })

  it('REMOTE-46 is not for programs that share what they hold', () => {
    const wire = new FakeWire()
    const connection = rig.service.admit('one', wire, { name: '', protocol: 2, part: null })
    connection.received(Buffer.from(`{"jsonrpc":"2.0","id":2,"method":"part.set","params":${JSON.stringify(PART)}}\n`))
    expect(rig.page.calls.at(-1)).toEqual({ method: 'part.set', part: PART })
  })
})

describe('REMOTE-31 the end of tmux', () => {
  it('a mark of a shell in there ends nothing, and that of the shell behind tmux does', async () => {
    await shine()
    await rig.desk.hear('one', { kind: 'ended' })
    expect(rig.lights).toEqual(['one'])
    rig.front = null
    await rig.desk.hear('one', { kind: 'ended' })
    expect([rig.lights, rig.take()]).toEqual([[], []])
  })
})
