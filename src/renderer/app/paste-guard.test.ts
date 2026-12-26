import { beforeEach, describe, expect, it } from 'vitest'
import { createOsd, type Osd } from '../effects'
import { QUESTION_SECONDS } from './channel-closer'
import { createPasteGuard } from './paste-guard'

const terminal = (modes: { bracketedPaste?: boolean; alternateScreen?: boolean } = {}) =>
  ({ modes: { bracketedPaste: false, alternateScreen: false, ...modes } })

describe('createPasteGuard', () => {
  const [cat, sh, zsh, vim] = [terminal(), terminal(), terminal({ bracketedPaste: true }), terminal({ alternateScreen: true })]
  let t: number
  let osd: Osd
  let confirms: boolean
  let mayPaste: (text: string, shell: ReturnType<typeof terminal> | null, isHeld?: boolean) => boolean

  beforeEach(() => {
    t = 100
    osd = createOsd()
    confirms = true
    const guard = createPasteGuard({ osd, now: () => t, confirms: () => confirms, onAsk: () => undefined })
    mayPaste = (text, shell, isHeld = false) => guard(text, shell, isHeld)
  })

  it('INPUT-14 asks before lines run at once, and lets the same paste in when it comes again', () => {
    expect(mayPaste('one\ntwo', cat)).toBe(false)
    expect(osd.text(t)).toBe('2 LINES RUN AT ONCE. PASTE AGAIN?')
    t += 1
    expect(mayPaste('one\ntwo', cat)).toBe(true)
    // It is answered, and stands in the way of what comes now.
    expect(osd.text(t)).toBe('')
  })

  it('INPUT-14 one answer is good for one paste', () => {
    expect(['one\ntwo', 'one\ntwo', 'one\ntwo'].map((text) => mayPaste(text, cat))).toEqual([false, true, false])
  })

  it.each([
    ['one line with its end', 'ls\n', '1 LINE RUNS AT ONCE. PASTE AGAIN?'],
    ['an end alone', '\r', '1 LINE RUNS AT ONCE. PASTE AGAIN?'],
    ['two lines with their ends', 'one\r\ntwo\r\n', '2 LINES RUN AT ONCE. PASTE AGAIN?'],
    ['an empty line and one without an end', 'one\n\ntwo\rthree', '4 LINES RUN AT ONCE. PASTE AGAIN?'],
    ['a whole file', 'x\n'.repeat(12_000), '12000 LINES RUN AT ONCE. PASTE AGAIN?'],
  ])('INPUT-14 says how many lines there are: %s', (_what, text, question) => {
    expect(mayPaste(text, cat)).toBe(false)
    expect(osd.text(t)).toBe(question)
  })

  it.each([
    ['a line without an end', () => mayPaste('rm -rf x', cat)],
    ['a program with bracketed paste, such as the prompt of zsh', () => mayPaste('one\ntwo', zsh)],
    ['a program on the alternate screen, such as vim', () => mayPaste('one\ntwo', vim)],
    ['a field of the monitor, such as the line of the search', () => mayPaste('one\ntwo', null)],
    ['a user who does not want to be asked', () => {
      confirms = false
      return mayPaste('one\ntwo', cat)
    }],
  ])('INPUT-14 does not ask about %s', (_what, paste) => {
    expect(paste()).toBe(true)
    expect(osd.text(t)).toBe('')
  })

  it('INPUT-15 asks anew about another text', () => {
    mayPaste('one\ntwo', cat)
    expect(mayPaste('one\nthree', cat)).toBe(false)
    expect(mayPaste('one\ntwo', cat)).toBe(false)
    expect(mayPaste('one\ntwo', cat)).toBe(true)
  })

  it('INPUT-15 asks anew in another channel', () => {
    mayPaste('one\ntwo', cat)
    expect(mayPaste('one\ntwo', sh)).toBe(false)
    expect(mayPaste('one\ntwo', cat)).toBe(false)
  })

  it('INPUT-15 asks anew when the question is no longer to be read', () => {
    mayPaste('one\ntwo', cat)
    t += QUESTION_SECONDS
    expect(mayPaste('one\ntwo', cat)).toBe(false)
    t += QUESTION_SECONDS - 0.01
    expect(mayPaste('one\ntwo', cat)).toBe(true)
    mayPaste('one\ntwo', cat)
    osd.notice('CHANNEL 2', t)
    expect(mayPaste('one\ntwo', cat)).toBe(false)
  })

  it('INPUT-14 a key that is held down does not answer the question it has caused', () => {
    expect(mayPaste('one\ntwo', cat)).toBe(false)
    for (let repeat = 0; repeat < 5; repeat += 1) expect(mayPaste('one\ntwo', cat, true)).toBe(false)
    expect(osd.text(t)).toBe('2 LINES RUN AT ONCE. PASTE AGAIN?')
    expect(mayPaste('one\ntwo', cat)).toBe(true)
    expect(mayPaste('one\ntwo', cat, true)).toBe(false)
    expect(osd.text(t)).toBe('')
    expect(mayPaste('word', cat, true)).toBe(true)
  })
})
