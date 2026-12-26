import { describe, expect, it } from 'vitest'
import { Stand } from '../copy'
import { createTestSession, screenText } from '../terminal/testing'
import { Hunt, type Direction } from './hunt'

const still = (): number => 0

/** A hunt with the stand that it is part of. */
class Search {
  readonly stand: Stand
  readonly hunt: Hunt

  constructor(session: ConstructorParameters<typeof Stand>[0]) {
    this.stand = new Stand(session, 1)
    this.hunt = new Hunt(this.stand)
  }

  look(needle: string, isFollowing: boolean): void { this.hunt.look(needle, isFollowing) }
  go(direction: Direction): void { this.hunt.go(direction) }
  letGo(): void { this.hunt.letGo() }
  advance(now: () => number): void {
    this.stand.update()
    this.hunt.advance(now)
  }
  get view(): Stand['view'] { return this.stand.view }
  get tally(): Hunt['tally'] { return this.hunt.tally }
}

/** 40 lines on a screen of 10; "cat" stands on the lines 5, 15, 25 and 35. */
async function setup(rows = 10, cols = 20) {
  const test = createTestSession(cols, rows, 1000)
  await test.feed(Array.from({ length: 40 }, (_, index) => (index % 10 === 5 ? `${index} cat` : String(index))).join('\r\n'))
  const { session } = test
  const { active } = session.engine.buffer
  const hunt = (needle: string | null, isFollowing = true): Search => {
    const created = new Search(session)
    if (needle !== null) {
      created.look(needle, isFollowing)
      created.advance(still)
    }
    return created
  }
  return { ...test, hunt, top: () => active.viewportY, bottom: () => active.baseY }
}

const at = ({ tally }: Pick<Hunt, 'tally'>): string => (tally === null ? '?' : `${tally.number}/${tally.count}`)

describe('FIND-05 from match to match', () => {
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
})

describe('SEL-02 FIND-08 from the cursor', () => {
  it('goes to the next match in either direction, around the ends, and leaves the view alone', async () => {
    const { hunt, top } = await setup()
    const { hunt: found } = hunt('cat', false)
    const from = (line: number, col: number, direction: Direction): number | undefined => {
      found.goFrom({ line, col }, direction)
      return found.current?.startLine
    }
    expect([from(20, 0, -1), from(20, 0, 1), from(3, 0, -1), from(39, 0, 1)]).toEqual([15, 25, 35, 5])
    expect([from(25, 3, -1), from(25, 3, 1)], 'at a match').toEqual([15, 35])
    expect([from(25, 4, -1), from(25, 6, -1), from(25, 4, 1)], 'inside one, and behind it').toEqual([15, 25, 35])
    expect(top()).toBe(30)
  })

  it('waits until everything is read', async () => {
    const { hunt } = await setup()
    const found = hunt(null)
    found.look('cat', false)
    found.hunt.goFrom({ line: 20, col: 0 }, -1)
    expect(found.hunt.current).toBeNull()
    found.advance(still)
    expect(found.hunt.current?.startLine).toBe(15)
  })
})

describe('FIND-07 the view after the search', () => {
  it('is where it began', async () => {
    const { hunt, session, top } = await setup()
    session.scrollLines(-3)
    const found = hunt('15')
    expect(top()).not.toBe(27)
    found.view.restore()
    expect(top()).toBe(27)
  })

  it('is the bottom when it began there, though more has come', async () => {
    const { hunt, feed, top, bottom } = await setup()
    const found = hunt('15')
    await feed('\r\nmore\r\nand more')
    found.advance(still)
    expect(top()).toBeLessThan(bottom())
    found.view.restore()
    expect(top()).toBe(bottom())
  })

  it('goes back while nothing is found', async () => {
    const { hunt, top } = await setup()
    const found = hunt('cat')
    found.go(-1)
    found.look('no such thing', true)
    found.advance(still)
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
    expect(found.view.shows({ startLine: 30, endLine: 30 })).toBe(true)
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
    const found = new Search(test.session)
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
  })
})

describe('TERM-16 another length of the history', () => {
  it('leaves the matches on the rows that are left, and the view where it is', async () => {
    const { hunt, session, top } = await setup()
    const found = hunt('cat')
    found.go(-1)
    expect(at(found)).toBe('3/4')
    session.setHistory(20)
    found.advance(still)
    expect(at(found), 'lines 10 to 39 are left').toBe('2/3')
    session.sync()
    expect(screenText(session)[4]).toBe('25 cat')
    found.go(-1)
    expect(at(found)).toBe('1/3')
    session.sync()
    expect(screenText(session)[4]).toBe('15 cat')
    session.setHistory(5)
    found.advance(still)
    expect(at(found), 'the one that was shown is gone').toBe('1/2')
    expect(top()).toBe(0)
    session.setHistory(1000)
    found.advance(still)
    expect(at(found)).toBe('1/2')
    expect(found.hunt.matchesInView).toEqual([{ startLine: 25, startCol: 3, endLine: 25, endCol: 6 }])
  })

  it('goes on with a search that is under way', async () => {
    const { hunt, session } = await setup()
    const found = hunt(null)
    found.look('cat', true)
    let time = 0
    found.advance(() => { time += 1; return time })
    expect(found.hunt.isComplete).toBe(false)
    session.setHistory(5)
    found.advance(still)
    expect(at(found)).toBe('2/2')
  })
})
