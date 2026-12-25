import { describe, expect, it } from 'vitest'
import { createCallRules, isNotification, titleStatus, type CallRules } from './call-rules'

const LIMIT = 10

describe('commands CALL-01', () => {
  type Step = (rules: CallRules) => void
  const at = {
    enter: (t: number): Step => (rules) => { rules.typed(t, '\r') },
    key: (t: number, data: string): Step => (rules) => { rules.typed(t, data) },
    prompt: (t: number): Step => (rules) => { rules.prompted(t) },
    start: (t: number): Step => (rules) => { rules.commandStarted(t) },
    fullScreen: (from: number, to: number): Step => (rules) => {
      rules.screenSwitched(from, true)
      rules.screenSwitched(to, false)
    },
    entersFullScreen: (t: number): Step => (rules) => { rules.screenSwitched(t, true) },
    leavesFullScreen: (t: number): Step => (rules) => { rules.screenSwitched(t, false) },
  }

  it.each<[string, readonly Step[], number, boolean]>([
    ['longer than the limit', [at.enter(0), at.start(0)], 10.1, true],
    ['shorter than the limit', [at.enter(0), at.start(0)], 9.9, false],
    ['long, after a long rest at the prompt', [at.prompt(0), at.enter(500), at.start(500)], 511, true],
    ['short, after a long rest at the prompt', [at.prompt(0), at.enter(500), at.start(500)], 501, false],
    ['an editor the user closes', [at.enter(0), at.start(0), at.fullScreen(0.1, 600)], 600.1, false],
    ['an editor, then a long build', [at.enter(0), at.start(0), at.fullScreen(0.1, 600)], 620, true],
    ['a long build, then a pager', [at.enter(0), at.start(0), at.fullScreen(50, 55)], 55.1, false],
    ['a program that dies in full screen', [at.enter(0), at.start(0), at.entersFullScreen(1)], 60, false],
    // A lost connection leaves the alternate screen behind, and the shell goes on in it.
    ['long, in the screen a dead program has left', [at.entersFullScreen(0), at.prompt(100), at.enter(105), at.start(105)], 120, true],
    ['an editor closed there', [at.entersFullScreen(0), at.prompt(100), at.enter(105), at.start(105), at.leavesFullScreen(600)], 600.1, false],
    // A reset reports the ordinary screen even where it was there all the time.
    ['a long build that resets the terminal', [at.enter(0), at.start(0), at.leavesFullScreen(59)], 60, true],
    ['long, stopped with Ctrl+C', [at.enter(0), at.start(0), at.key(59.8, '\x03')], 60, false],
    ['a session the user leaves', [at.enter(0), at.start(0), at.key(59, 'exit'), at.enter(59.5)], 60, false],
    ['long, with something typed ahead', [at.enter(0), at.start(0), at.key(30, 'ls')], 60, true],
    ['long, answering a query at its end', [at.enter(0), at.start(0), at.key(59.9, '\x1b[?1;2c')], 60, true],
    // bash before 4.4 tells the start only together with the end.
    ['long, start told late', [at.prompt(0), at.enter(100), at.start(120)], 120, true],
    ['short, start told late', [at.prompt(0), at.enter(100), at.start(101.5)], 101.5, false],
    ['long, typed ahead and told late', [at.enter(0), at.key(5, 'make\r'), at.start(8), at.prompt(8), at.start(30)], 30, true],
    ['short, typed ahead and told late', [at.enter(0), at.key(5, 'ls\r'), at.start(20), at.prompt(20), at.start(20.3)], 20.3, false],
    ['short, told late, long after the one before it', [at.enter(0), at.start(5), at.prompt(5), at.enter(500), at.start(501.5)], 501.5, false],
    ['short, told late, but long in typing', [at.prompt(0), at.key(1, 'l'), at.key(99, 's'), at.enter(100), at.start(101.5)], 101.5, false],
    ['of several lines, told late', [at.prompt(0), at.enter(100), at.enter(101), at.start(120)], 120, true],
  ])('%s', (_, steps, end, expected) => {
    const rules = createCallRules()
    for (const step of steps) step(rules)
    expect(rules.commandFinished(end, LIMIT)).toBe(expected)
  })

  it('never call when the user has turned that off', () => {
    const rules = createCallRules()
    rules.commandStarted(0)
    expect(rules.commandFinished(9999, 0)).toBe(false)
  })

  it('each count from their own start', () => {
    const rules = createCallRules()
    rules.typed(0, '\r')
    rules.commandStarted(0)
    expect(rules.commandFinished(20, LIMIT)).toBe(true)
    rules.prompted(20)
    rules.typed(25, '\r')
    rules.commandStarted(25)
    expect(rules.commandFinished(26.5, LIMIT)).toBe(false)
  })
})

describe('titleStatus CALL-02', () => {
  it.each([
    // Claude Code 2.1.x: half circles while it works, an eight-spoked asterisk while it rests or waits.
    ['◐ Fix the tests', 'busy'],
    ['◑ Fix the tests', 'busy'],
    ['✳ Fix the tests', 'idle'],
    // Earlier versions, and other programs, turn dots of braille.
    ['⠂ Claude Code', 'busy'],
    ['⠐ Claude Code', 'busy'],
    ['⠋ building', 'busy'],
    ['✳\ufe0e Claude Code', 'idle'],
    ['✳', 'idle'],
    ['◐', 'busy'],
    ['', null],
    ['zsh', null],
    ['~/projects/◐ demo', null],
    ['◐half', null],
    ['✳️work', null],
    ['* notes.md - vim', null],
    ['> prompt', null],
    ['✶ star', null],
  ] as const)('%j is %s', (title, expected) => {
    expect(titleStatus(title)).toBe(expected)
  })
})

describe('titles CALL-02', () => {
  const titled = (...titles: readonly string[]): boolean[] => {
    const rules = createCallRules()
    rules.typed(0, '\r')
    return titles.map((title, index) => rules.titled(10 + index, title))
  }

  it('call once when busy turns to idle', () => {
    expect(titled('✳ Claude Code', '◐ Fix it', '◑ Fix it', '✳ Fix it', '✳ Fix it')).toEqual([false, false, false, true, false])
  })

  it('call again after more work', () => {
    expect(titled('◐ a', '✳ a', '◐ a', '✳ a')).toEqual([false, true, false, true])
  })

  it('stay silent when a program with a spinner leaves or shows something else', () => {
    expect(titled('⠋ building', 'zsh', '✳ Claude Code')).toEqual([false, false, false])
    expect(titled('⠋ building', '')).toEqual([false, false])
  })

  it('stay silent when the user has just stopped the work', () => {
    const rules = createCallRules()
    rules.titled(10, '◐ Fix it')
    rules.typed(20, '\x1b')
    expect(rules.titled(20.2, '✳ Fix it')).toBe(false)
  })

  it('do not carry over from one command to the next', () => {
    const rules = createCallRules()
    rules.commandStarted(0)
    rules.titled(1, '◐ Fix it')
    rules.commandFinished(60, 0)
    rules.commandStarted(100)
    expect(rules.titled(101, '✳ Claude Code')).toBe(false)
  })
})

describe('isNotification CALL-02', () => {
  it.each([
    [9, 'Build finished', true],
    [9, '\n\nClaude Code:\nwaits for you', true],
    [9, '3 files changed', true],
    [9, '', false],
    // ConEmu numbers its own commands: 4 is progress, 9 the working directory.
    [9, '4;1;50', false],
    [9, '4;0', false],
    [9, '4', false],
    [9, '9;/Users/me', false],
    [9, '12', false],
    [777, 'notify;Title;Body', true],
    [777, 'notify', true],
    [777, 'precmd', false],
    [777, 'notifyall;x', false],
    [99, ';Hello', true],
    [99, 'i=1:d=0:p=title;Hello', false],
    [99, 'i=1:d=1:p=body;World', true],
    [99, 'i=1:p=body;World', true],
    [99, 'i=1:p=close;', false],
    [99, 'i=1:p=?;', false],
    [99, 'i=1:p=alive;', false],
    [99, 'Hello', false],
  ] as const)('OSC %i with %j: %s', (number, data, expected) => {
    expect(isNotification(number, data)).toBe(expected)
  })

  it('NFR-09 is not kept busy by a long one', () => {
    expect(isNotification(99, `${'d=0:'.repeat(1_000_000)};x`)).toBe(false)
  })
})
