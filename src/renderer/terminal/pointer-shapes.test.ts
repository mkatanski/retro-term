import { describe, expect, it } from 'vitest'
import { POINTER_SHAPES } from './pointer-shapes'
import { createTestSession } from './testing'

const osc = (text: string, end = '\x1b\\'): string => `\x1b]22;${text}${end}`
const ALTERNATE = '\x1b[?1049h'
const NORMAL = '\x1b[?1049l'

const setup = () => {
  const test = createTestSession()
  const answer = async (question: string): Promise<string | undefined> => {
    test.sent.length = 0
    await test.feed(osc(`?${question}`))
    return test.sent.length > 1 ? 'more than one' : test.sent[0]
  }
  return { ...test, answer, shape: () => test.session.pointerShape }
}

describe('INPUT-22 the shape of the pointer', () => {
  it('is the usual one until a program sets another', async () => {
    const { feed, shape } = setup()
    expect(shape()).toBeNull()
    await feed(osc('crosshair'))
    expect(shape()).toBe('crosshair')
    await feed(osc('=wait', '\x07'))
    expect(shape()).toBe('wait')
    await feed(osc(''))
    expect(shape()).toBeNull()
  })

  it.each(POINTER_SHAPES)('knows %s', async (name) => {
    const { feed, shape, answer } = setup()
    await feed(osc(name))
    expect(shape()).toBe(name)
    expect(await answer(name)).toBe(osc('1'))
  })

  it.each(['none', 'left_ptr', 'POINTER', ' pointer', 'url(x)', 'pointer;color:red', 'constructor', '__current__', '*'])('takes %j for no name', async (name) => {
    const { feed, shape, answer } = setup()
    await feed(`${osc('help')}${osc(name)}${osc(`=${name}`)}${osc(`>${name}`)}`)
    expect(shape()).toBe('help')
    await feed(osc('<'))
    expect(shape(), 'nothing was pushed').toBeNull()
    if (!name.startsWith('__')) expect(await answer(name)).toBe(osc('0'))
  })

  it('puts shapes on top of one another and takes them off again', async () => {
    const { feed, shape } = setup()
    await feed(`${osc('>wait')}${osc('>help,grab')}`)
    expect(shape()).toBe('grab')
    await feed(osc('move'))
    expect(shape(), 'setting changes the one on top').toBe('move')
    await feed(osc('<'))
    expect(shape()).toBe('help')
    await feed(osc('<anything'))
    expect(shape()).toBe('wait')
    await feed(osc('<').repeat(3))
    expect(shape()).toBeNull()
    await feed(osc('text'))
    expect(shape()).toBe('text')
  })

  it('NFR-09 keeps the last 16', async () => {
    const { feed, shape } = setup()
    await feed(`${osc('>wait')}${osc('>help').repeat(16)}${osc('<').repeat(15)}`)
    expect(shape()).toBe('help')
    await feed(osc('<'))
    expect(shape()).toBeNull()
  })

  it('has shapes of their own for the two screens', async () => {
    const { feed, shape } = setup()
    await feed(`${osc('>wait')}${ALTERNATE}`)
    expect(shape()).toBeNull()
    await feed(osc('>crosshair'))
    expect(shape()).toBe('crosshair')
    await feed(NORMAL)
    expect(shape()).toBe('wait')
  })

  it('answers what the pointer is and which shapes there are, in the order of the question', async () => {
    const { feed, answer } = setup()
    expect(await answer('__current__')).toBe(osc('0'))
    await feed(osc('>wait'))
    expect(await answer('__current__')).toBe(osc('wait'))
    expect(await answer('pointer,nonsense,__default__,__grabbed__,__current__,,crosshair')).toBe(osc('1,0,text,text,wait,0,1'))
  })

  it('NFR-09 answers a question without end only in part', async () => {
    const { feed, sent, shape } = setup()
    await feed(osc(`?${'pointer,'.repeat(100_000)}`))
    expect(sent.join('').length).toBeLessThan(300)
    await feed(osc(`>${'wait,'.repeat(100_000)}`))
    expect(shape()).toBe('wait')
    await feed(osc('<').repeat(16))
    expect(shape()).toBeNull()
  })

  it.each([['a reset', '\x1bc'], ['a soft reset', '\x1b[!p'], ['the end of a command', '\x1b]133;D;0\x07'], ['the next prompt', '\x1b]133;A\x07']])(
    '%s brings the usual one back, on both screens', async (_name, sequence) => {
      const { feed, shape } = setup()
      await feed(`\x1b]133;A\x07\x1b]133;C\x07${osc('>wait')}${ALTERNATE}${osc('>help')}${sequence}`)
      expect(shape()).toBeNull()
      await feed(NORMAL)
      expect(shape()).toBeNull()
    })

  it('a prompt may choose one for itself', async () => {
    const { feed, shape } = setup()
    await feed(`\x1b]133;D;0\x07\x1b]133;A\x07${osc('crosshair')}$ \x1b]133;B\x07`)
    expect(shape()).toBe('crosshair')
  })
})
