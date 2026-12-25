import { describe, expect, it } from 'vitest'
import { createTestSession, screenText } from '../terminal/testing'
import { Hunt } from './hunt'

const still = (): number => 0

/** 40 lines on a screen of 10; "cat" stands on the lines 5, 15, 25 and 35. */
async function setup(rows = 10, cols = 20) {
  const test = createTestSession(cols, rows, 1000)
  await test.feed(Array.from({ length: 40 }, (_, index) => (index % 10 === 5 ? `${index} cat` : String(index))).join('\r\n'))
  const { session } = test
  const { active } = session.engine.buffer
  const hunt = (needle: string | null, isFollowing = true): Hunt => {
    const created = new Hunt(session, 1)
    if (needle !== null) {
      created.look(needle, isFollowing)
      created.advance(still)
    }
    return created
  }
  return { ...test, hunt, top: () => active.viewportY, bottom: () => active.baseY, selected: () => session.selection.span }
}

const at = ({ tally }: Hunt): string => (tally === null ? '?' : `${tally.number}/${tally.count}`)

describe('FIND-02 from match to match', () => {
  it('begins with the newest and goes to older ones, around the end', async () => {
    const { hunt } = await setup()
    const found = hunt('cat')
    const seen = [at(found)]
    for (let step = 0; step < 5; step += 1) {
      found.go(-1)
      seen.push(at(found))
    }
    expect(seen).toEqual(['4/4', '3/4', '2/4', '1/4', '4/4', '3/4'])
    found.go(1)
    found.go(1)
    expect(at(found)).toBe('1/4')
  })

  it('brings the match into view with what is around it', async () => {
    const { hunt, top, session } = await setup()
    const found = hunt('cat')
    expect(top()).toBe(30)
    found.go(-1)
    expect(top()).toBe(21)
    session.sync()
    expect(screenText(session)[4]).toBe('25 cat')
    found.go(-1)
    found.go(-1)
    expect(top()).toBe(1)
  })

  it('begins above what the user looks at', async () => {
    const { hunt, session } = await setup()
    session.scrollLines(-12)
    expect(at(hunt('cat')), 'lines 18 to 27 are shown').toBe('3/4')
    session.scrollLines(-100)
    expect(at(hunt('cat'))).toBe('1/4')
    expect(at(hunt('39')), 'nothing above').toBe('1/1')
  })

  it('narrows from where it began, not from the match before', async () => {
    const { hunt, top } = await setup()
    const found = hunt('5 cat')
    expect(at(found)).toBe('4/4')
    found.look('1', true)
    found.advance(still)
    expect(at(found)).toBe('14/14')
    expect(top(), 'line 31 is in view already').toBe(30)
    found.look('15 ', true)
    found.advance(still)
    expect(top()).toBe(11)
    found.look('', true)
    found.advance(still)
    expect(at(found)).toBe('?')
    expect(top(), 'nothing to look at').toBe(30)
    found.look('dog', true)
    found.advance(still)
    expect(at(found)).toBe('0/0')
    found.go(-1)
    expect(at(found)).toBe('0/0')
  })

  it('an old search comes into view with the first step', async () => {
    const { hunt, top } = await setup()
    const found = hunt('15 cat', false)
    expect(top()).toBe(30)
    found.go(-1)
    expect(at(found)).toBe('1/1')
    expect(top()).toBe(11)
    const other = hunt('cat', false)
    expect(at(other), 'the newest above line 20').toBe('2/4')
  })

  it('a step waits until everything is read', async () => {
    const { hunt } = await setup()
    const found = hunt(null)
    found.look('cat', true)
    found.go(-1)
    expect(at(found)).toBe('?')
    found.advance(still)
    expect(at(found)).toBe('3/4')
  })

  it('no step is lost, however fast they come', async () => {
    const { hunt } = await setup()
    const found = hunt(null)
    found.look('cat', true)
    for (const direction of [-1, -1, -1, 1] as const) found.go(direction)
    found.advance(still)
    expect(at(found)).toBe('2/4')
  })

  it('nor is one without the line', async () => {
    const { hunt, selected } = await setup()
    const errand = hunt(null)
    errand.look('cat', true)
    errand.goFromSelection(-1)
    errand.go(-1)
    errand.end()
    expect(selected()?.startLine).toBe(25)
  })
})

describe('FIND-02 without the line', () => {
  it('goes on from the selected match', async () => {
    const { session, selected } = await setup()
    const step = (direction: 1 | -1): number | undefined => {
      const found = new Hunt(session, 0)
      found.look('cat', true)
      found.goFromSelection(direction)
      found.advance(still)
      found.end()
      return selected()?.startLine
    }
    expect([step(-1), step(-1), step(-1), step(1), step(1), step(1), step(1)]).toEqual([35, 25, 15, 25, 35, 5, 15])
    session.selection.clear()
    session.scrollToBottom()
    expect(step(1), 'around the end').toBe(5)
  })
})

describe('FIND-03 the end', () => {
  it('is where it began when the user only looked', async () => {
    const { hunt, session, top, selected } = await setup()
    session.scrollLines(-3)
    const found = hunt('15')
    expect(top()).not.toBe(27)
    found.end()
    expect(top()).toBe(27)
    expect(selected()).toBeNull()
  })

  it('is the bottom when it began there, though more has come', async () => {
    const { hunt, feed, top, bottom } = await setup()
    const found = hunt('15')
    await feed('\r\nmore\r\nand more')
    found.advance(still)
    expect(top()).toBeLessThan(bottom())
    found.end()
    expect(top()).toBe(bottom())
  })

  it('is the match after a step, and it is selected', async () => {
    const { hunt, session, top } = await setup()
    const found = hunt('cat')
    found.go(-1)
    const before = top()
    found.end()
    expect(top()).toBe(before)
    expect(session.selection.text()).toBe('cat')
    expect(session.selection.span?.startLine).toBe(25)
  })

  it('counts output that came just before', async () => {
    const { hunt, feed, session } = await setup()
    const found = hunt('cat')
    found.go(-1)
    await feed('\r\nmore')
    found.end()
    expect(session.selection.span?.startLine).toBe(25)
  })

  it('is where it began when typing went on after a step', async () => {
    const { hunt, top } = await setup()
    const found = hunt('cat')
    found.go(-1)
    found.look('15 cat', true)
    found.advance(still)
    found.end()
    expect(top()).toBe(30)
  })
})

describe('FIND-01 the row under the line', () => {
  it('comes up when the user scrolls past the end, and goes back', async () => {
    const { view } = (await setup()).hunt(null)
    expect(view.lift).toBe(0)
    expect(view.wheel(-10)).toBe(false)
    expect(view.wheel(10)).toBe(true)
    expect(view.lift).toBe(1)
    expect(view.wheel(10)).toBe(false)
    expect(view.wheel(-10)).toBe(true)
    expect(view.lift).toBe(0)
  })

  it('comes up when the match is there', async () => {
    const { hunt, top, bottom } = await setup()
    const found = hunt('39')
    expect(top()).toBe(bottom())
    expect(found.view.lift).toBe(1)
    found.look('30', true)
    found.advance(still)
    expect(found.view.lift, 'line 30 is above the tube now').toBe(0)
    expect(found.view.shows({ startLine: 30, startCol: 0, endLine: 30, endCol: 2 })).toBe(true)
  })

  it('is no matter further up, where the terminal scrolls', async () => {
    const { hunt, session } = await setup()
    const found = hunt('39')
    session.scrollLines(-1)
    expect(found.view.lift).toBe(0)
    expect(found.view.wheel(10)).toBe(false)
  })
})

describe('FIND-01 while output goes on', () => {
  const lines = (count: number, text = 'more'): string => `\r\n${text}`.repeat(count)

  it('the count is right and the match stays the same', async () => {
    const { hunt, feed } = await setup()
    const found = hunt('cat')
    found.go(-1)
    await feed(lines(5, 'a cat'))
    found.advance(still)
    expect(at(found)).toBe('3/9')
  })

  it('the match stays in view until the user scrolls', async () => {
    const { hunt, feed, session } = await setup()
    const found = hunt('cat')
    const match = { startLine: 35, startCol: 3, endLine: 35, endCol: 6 }
    for (let round = 0; round < 10; round += 1) {
      await feed(lines(3))
      found.advance(still)
      expect(found.view.shows(match)).toBe(true)
    }
    found.letGo()
    session.scrollToBottom()
    await feed(lines(3))
    found.advance(still)
    expect(found.view.shows(match)).toBe(false)
  })

  it('the next one takes the place of a match that is gone', async () => {
    const test = createTestSession(20, 5, 10)
    await test.feed(Array.from({ length: 15 }, (_, index) => `cat ${index}`).join('\r\n'))
    const found = new Hunt(test.session, 1)
    found.look('cat', true)
    found.advance(still)
    found.go(1)
    expect(at(found)).toBe('1/15')
    await test.feed('\r\nx\r\ny')
    found.advance(still)
    expect(at(found)).toBe('1/13')
    expect(test.session.engine.buffer.active.viewportY).toBe(0)
  })

  it('begins anew when the lines are other ones', async () => {
    const { hunt, session, feed } = await setup()
    const found = hunt('cat')
    found.go(-1)
    session.resize(3, 10)
    found.advance(still)
    expect(at(found)).toMatch(/^[34]\/4$/)
    await feed('\x1b[?1049hcat on the other screen')
    found.advance(still)
    expect(at(found)).toBe('1/1')
    await feed('\x1b[?1049l\x1bc')
    found.advance(still)
    expect(at(found)).toBe('0/0')
    found.end()
  })
})
