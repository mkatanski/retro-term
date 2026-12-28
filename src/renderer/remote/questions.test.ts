import { describe, expect, it } from 'vitest'
import { createQuestions } from './questions'

function setUp() {
  const log: string[] = []
  const questions = createQuestions({ onAnswer: (number, verdict) => { log.push(`${number} ${verdict}`) }, onCall: (session) => { log.push(`call ${session}`) } })
  const place = { session: 'one' as string | null, isFree: true }
  const look = (t: number): number | null => questions.look(t, place)?.question.number ?? null
  return { questions, place, look, log }
}
const ask = (number: number, session = 'one') => ({ number, session, server: null, mayTrust: false })

describe('REMOTE-15 when a question is on the tube', () => {
  it('only in the channel shown; until then its lamp calls, once', () => {
    const { questions, place, look, log } = setUp()
    questions.asked(ask(1, 'two'))
    expect([look(0), look(1), log]).toEqual([null, null, ['call two']])
    place.session = 'two'
    expect(look(2)).toBe(1)
    place.session = null
    expect(look(3)).toBeNull()
    expect(log).toHaveLength(1)
  })

  it('not while something else has the tube', () => {
    const { questions, place, look, log } = setUp()
    place.isFree = false
    questions.asked(ask(1))
    expect([look(0), log]).toEqual([null, ['call one']])
    place.isFree = true
    expect(look(1)).toBe(1)
    place.isFree = false
    expect(look(2)).toBeNull()
  })

  it('one at a time, and never less than a second between two (REMOTE-18)', () => {
    const { questions, look } = setUp()
    questions.asked(ask(1))
    questions.asked(ask(2))
    expect([look(0), look(0.1)]).toEqual([1, 1])
    questions.withdrawn(1)
    expect([look(0.2), look(1.05)]).toEqual([null, null])
    expect(questions.nextChange(0.5)).toBeCloseTo(1.1)
    expect(look(1.1)).toBe(2)
  })

  it('does not come back sooner either when it was only covered', () => {
    const { questions, place, look } = setUp()
    questions.asked(ask(1))
    look(0)
    let shown = 0
    let was = true
    for (let t = 0.05; t < 10; t += 0.05) {
      place.isFree = !place.isFree
      const is = look(t) !== null
      if (is && !was) shown += 1
      was = is
    }
    expect(shown).toBeLessThanOrEqual(10)
  })
})

describe('REMOTE-14 how long it waits', () => {
  it('30 seconds on the tube without an answer are a no', () => {
    const { questions, look, log } = setUp()
    questions.asked(ask(1))
    look(5)
    look(6)
    expect(questions.nextChange(6)).toBe(35)
    expect([look(34.9), log]).toEqual([1, []])
    expect([look(35), log]).toEqual([null, ['1 no']])
  })

  it('time in which nobody could see it does not count', () => {
    const { questions, place, look, log } = setUp()
    questions.asked(ask(1))
    look(0)
    look(20)
    place.session = 'two'
    look(20)
    look(500)
    place.session = 'one'
    look(500)
    expect([look(509.9), log]).toEqual([1, ['call one']])
    look(510)
    expect(log).toEqual(['call one', '1 no'])
  })
})

describe('REMOTE-11 how it is answered', () => {
  it('once, and not before it could be read', () => {
    const { questions, look, log } = setUp()
    questions.asked(ask(1))
    expect(questions.look(10, { session: 'one', isFree: true })?.isReady).toBe(false)
    questions.answer('once')
    expect(log).toEqual([])
    expect(questions.nextChange(10)).toBe(10.5)
    expect(questions.look(10.5, { session: 'one', isFree: true })?.isReady).toBe(true)
    questions.answer('once')
    questions.answer('no')
    expect([log, look(12)]).toEqual([['1 once'], null])
    expect(questions.nextChange(12)).toBe(Number.POSITIVE_INFINITY)
  })

  it('and not at all when nobody waits any more', () => {
    const { questions, look, log } = setUp()
    questions.asked(ask(1))
    look(0)
    look(1)
    questions.withdrawn(1)
    questions.answer('once')
    expect([look(1), log]).toEqual([null, []])
  })
})
