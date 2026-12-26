import { describe, expect, it } from 'vitest'
import type { AppleValue } from '../native/native-addon'
import { findObjects, oneChannel, valueOf, type Monitor } from './find-objects'
import { readObject } from './read-object'
import { ScriptError } from './script-error'
import { all, channel, channelId, compare, examined, logic, object, property } from './testing'

const monitor: Monitor = {
  name: 'Retro-Term',
  version: '5.0.0',
  channels: [
    { number: 1, title: 'zsh', folder: '/Users/someone', isShown: false, isBusy: false },
    { number: 3, title: 'Vim notes', folder: null, isShown: true, isBusy: true },
    { number: 4, title: 'zsh', folder: '/tmp', isShown: false, isBusy: true },
  ],
}
const get = (value: AppleValue): AppleValue => valueOf(findObjects(readObject(value), monitor))
const refusal = (value: AppleValue): number => {
  try {
    get(value)
  } catch (error) {
    if (error instanceof ScriptError) return error.number
    throw error
  }
  throw new Error('It was found')
}
const whose = (test: AppleValue): AppleValue => object('RTch', 'test', test)
const its = (code: string): AppleValue => property(code, examined)

describe('SCRIPT-01 what a script asks for', () => {
  it('has the channels by their numbers, whether or not there are gaps', () => {
    expect(get(channel(3))).toEqual(channelId(3))
    expect(get(channelId(4))).toEqual(channelId(4))
    expect(refusal(channel(2))).toBe(-1728)
    expect(refusal(channelId(2))).toBe(-1728)
    expect(refusal(channel(0))).toBe(-1728)
  })

  it('counts from the end, and knows the middle and any one', () => {
    expect(get(channel(-1))).toEqual(channelId(4))
    expect(get(channel(-3))).toEqual(channelId(1))
    expect(refusal(channel(-4))).toBe(-1728)
    const ordinal = (code: string): AppleValue => channel({ type: 'abso', code })
    expect(get(ordinal('firs'))).toEqual(channelId(1))
    expect(get(ordinal('last'))).toEqual(channelId(4))
    expect(get(ordinal('midd'))).toEqual(channelId(3))
    expect(get(property('ID  ', ordinal('any ')))).toBe(3)
  })

  it('tells what there is to tell about a channel', () => {
    expect(get(property('ID  ', channel(3)))).toBe(3)
    expect(get(property('RTti', channel(3)))).toBe('Vim notes')
    expect(get(property('RTfo', channel(1)))).toBe('/Users/someone')
    expect(get(property('RTfo', channel(3)))).toEqual({ type: 'type', code: 'msng' })
    expect(get(property('RTsh', channel(3)))).toBe(true)
    expect(get(property('RTbu', channel(1)))).toBe(false)
    expect(get(property('pcls', channel(1)))).toEqual({ type: 'type', code: 'RTch' })
    expect(refusal(property('ctxt', channel(1)))).toBe(-1728)
  })

  it('tells it about all of them at once', () => {
    expect(get(channel(all))).toEqual([channelId(1), channelId(3), channelId(4)])
    expect(get(property('RTti', channel(all)))).toEqual(['zsh', 'Vim notes', 'zsh'])
  })

  it('goes through them in a loop, by their places', () => {
    const item = (n: number): AppleValue => object('cobj', 'indx', n, channel(all))
    expect(get(item(2))).toEqual(channelId(3))
    expect(get(property('ID  ', item(3)))).toBe(4)
    expect(refusal(item(4))).toBe(-1728)
  })

  it('knows the application and the channel on the tube', () => {
    expect(get(property('pnam'))).toBe('Retro-Term')
    expect(get(property('vers'))).toBe('5.0.0')
    expect(get(property('RTsc'))).toEqual(channelId(3))
    expect(get(property('RTti', property('RTsc')))).toBe('Vim notes')
    expect(refusal(property('RTti'))).toBe(-1728)
    expect(refusal(null)).toBe(-1700)
  })

  it('finds the channels of which something is true', () => {
    const numbers = (test: AppleValue): AppleValue => get(property('ID  ', whose(test)))
    expect(numbers(compare(its('RTbu'), '=   ', true))).toEqual([3, 4])
    expect(numbers(compare(its('RTti'), '=   ', 'ZSH'))).toEqual([1, 4])
    expect(numbers(compare(its('RTti'), 'cont', 'notes'))).toEqual([3])
    expect(numbers(compare(its('RTti'), 'bgwt', 'vim'))).toEqual([3])
    expect(numbers(compare(its('RTfo'), 'ends', 'tmp'))).toEqual([4])
    expect(numbers(compare(its('ID  '), '>   ', 1))).toEqual([3, 4])
    expect(numbers(compare(its('ID  '), '<=  ', 3))).toEqual([1, 3])
    expect(numbers(logic('NOT ', compare(its('RTbu'), '=   ', true)))).toEqual([1])
    expect(numbers(logic('AND ', compare(its('RTbu'), '=   ', true), compare(its('RTti'), '=   ', 'zsh')))).toEqual([4])
    expect(numbers(logic('OR  ', compare(its('RTsh'), '=   ', true), compare(its('ID  '), '=   ', 1)))).toEqual([1, 3])
    expect(numbers(compare(its('RTti'), '=   ', 'nobody'))).toEqual([])
    // Things that cannot be compared are not alike, and that is all.
    expect(numbers(compare(its('RTti'), '>   ', 5))).toEqual([])
  })

  it('takes the first of those it has found, by its place', () => {
    const busy = whose(compare(its('RTbu'), '=   ', true))
    expect(get(object('RTch', 'indx', 1, busy))).toEqual(channelId(3))
    expect(refusal(object('RTch', 'indx', 3, busy))).toBe(-1728)
  })

  it.each([
    ['another relation', compare(its('RTbu'), 'like', true)],
    ['another operator', logic('XOR ', compare(its('RTbu'), '=   ', true))],
    ['no test', 5],
    ['a property there is not', compare(its('ctxt'), '=   ', 'x')],
    ['the wrong way round', compare(5, '=   ', its('ID  '))],
  ] as const)('answers a test with %s with an error', (_, test) => {
    expect([-1700, -1728]).toContain(refusal(whose(test)))
  })
})

describe('SCRIPT-02 the channel a command is about', () => {
  const one = (value: AppleValue): number => oneChannel(readObject(value), monitor)

  it('is exactly one', () => {
    expect(one(channel(3))).toBe(3)
    expect(one(property('RTsc'))).toBe(3)
    expect(one(whose(compare(its('RTsh'), '=   ', true)))).toBe(3)
    for (const value of [channel(all), whose(compare(its('RTbu'), '=   ', true)), property('RTti', channel(1)), property('pnam')]) {
      expect(() => one(value)).toThrow(ScriptError)
    }
    expect(() => one(channel(2))).toThrow('There is no channel 2.')
  })
})
