import { describe, expect, it } from 'vitest'
import { parseScriptAnswer } from './parse-answer'

const channel = { number: 1, id: 'a', title: 'zsh', folder: '/tmp', isWorking: false, isShown: true }

describe('SCRIPT-01 what the page says about its channels', () => {
  it('is taken when it has the right form', () => {
    expect(parseScriptAnswer({ ticket: 1, channels: [channel, { ...channel, number: 2, id: null, folder: null, isShown: false }] })).toEqual({
      ticket: 1, channels: [channel, { ...channel, number: 2, id: null, folder: null, isShown: false }],
    })
    expect(parseScriptAnswer({ ticket: 1, refusal: 'no' })).toEqual({ ticket: 1, refusal: 'no' })
  })

  it('SCRIPT-04 loses whatever else is there, such as the text of a channel', () => {
    expect(parseScriptAnswer({ ticket: 1, channels: [{ ...channel, text: 'secret' }], text: 'secret' })).toEqual({ ticket: 1, channels: [channel] })
  })

  it('NFR-09 is bounded', () => {
    const long = parseScriptAnswer({ ticket: 1, channels: [{ ...channel, title: 'x'.repeat(100_000) }] })
    expect(long !== null && 'channels' in long ? long.channels[0]?.title.length : 0).toBe(1_000)
    expect(parseScriptAnswer({ ticket: 1, channels: Array(9).fill(channel) })).toBeNull()
  })

  it.each([
    null, 5, {}, { ticket: 1 }, { ticket: -1, refusal: 'x' }, { ticket: 1, channels: 5 }, { ticket: 1, channels: [null] }, { ticket: 1, channels: [{ ...channel, number: 9 }] },
    { ticket: 1, channels: [{ ...channel, id: 5 }] }, { ticket: 1, channels: [{ ...channel, title: 5 }] }, { ticket: 1, channels: [{ ...channel, folder: 'x' }] }, { ticket: 1, channels: [{ ...channel, isShown: 1 }] }, { ticket: 1, channels: [{ ...channel, isWorking: undefined }] },
  ])('is refused in any other form: %j', (value) => {
    expect(parseScriptAnswer(value)).toBeNull()
  })
})
