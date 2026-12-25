import { afterEach, describe, expect, it } from 'vitest'
import { createTestSession, type TestSession } from '../terminal/testing'
import { StreamMarks } from './stream-marks'

const open: { readonly test: TestSession; readonly marks: StreamMarks }[] = []

/** Tokens count up, so that every instance gets another one. */
let seed = 0
function setUp(): { test: TestSession; marks: StreamMarks; ran: string[]; note: (name: string) => string } {
  const test = createTestSession()
  seed += 1
  const marks = new StreamMarks(test.session.engine.parser, (bytes) => bytes.fill(seed))
  open.push({ test, marks })
  const ran: string[] = []
  return { test, marks, ran, note: (name) => marks.mark(() => { ran.push(name) }) }
}

afterEach(() => {
  for (const { test, marks } of open.splice(0)) {
    marks.dispose()
    test.session.dispose()
  }
})

describe('StreamMarks', () => {
  it('runs things in the order of the output, each one once', async () => {
    const { test, marks, ran, note } = setUp()
    const [one, two] = [note('one'), note('two')]
    await test.feed(`a${one}b${two}${one}`)
    expect(ran).toEqual(['one', 'two'])
    expect(marks.waiting).toBe(0)
  })

  it('NFR-09: no program can guess a mark: the number alone does nothing, nor does the mark of another terminal', async () => {
    const { test, ran, note } = setUp()
    const mark = note('real')
    const number = mark.slice(mark.lastIndexOf(';') + 1, -1)
    const forged = [`\x1b]7717;${number}\x07`, `\x1b]7717;;${number}\x07`, `\x1b]7717;${'0'.repeat(32)};${number}\x07`, `\x1b]7717\x07`, setUp().note('other')]
    await test.feed(forged.join(''))
    expect(ran).toEqual([])
    await test.feed(mark)
    expect(ran).toEqual(['real'])
  })

  it('NFR-09: every terminal draws its own token from the random source', () => {
    expect(setUp().note('a')).not.toBe(setUp().note('a'))
    const session = createTestSession().session
    const [one, two] = [new StreamMarks(session.engine.parser), new StreamMarks(session.engine.parser)]
    const [a, b] = [one, two].map((marks) => marks.mark(() => undefined).split(';')[1] ?? '')
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
    session.dispose()
  })

  it('works after a full reset, a soft reset and in the middle of a sequence that was cut off', async () => {
    for (const before of ['\x1bc', '\x1b[!p', '\x1b[12;', '\x1b]0;title', '\x1bP1$r', '\x1b_x', '\x1b', '\x1b]7717;1']) {
      const { test, marks, ran, note } = setUp()
      await test.feed(`${note('one')}${before}${note('two')}${before}\x18`)
      expect(ran, JSON.stringify(before)).toEqual(['one', 'two'])
      expect(marks.waiting).toBe(0)
    }
  })

  it('NFR-09: forgets a mark that never arrived as soon as a later one does', async () => {
    const { test, marks, ran, note } = setUp()
    for (let index = 0; index < 1_000; index += 1) note('lost')
    await test.feed(note('here'))
    expect(ran).toEqual(['here'])
    expect(marks.waiting).toBe(0)
  })
})
