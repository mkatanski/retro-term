import type { Terminal } from '@xterm/headless'

/** What a program may ask of the keyboard: https://sw.kovidgoyal.net/kitty/keyboard-protocol/ */
export const KeyboardFlag = {
  /** Keys that look alike in the old encoding are told apart. */
  Disambiguate: 1,
  /** Held and released keys are reported, too. */
  EventTypes: 2,
  /** With the key also what it gives with Shift, and what is there on a US keyboard. */
  Alternates: 4,
  /** Every key is a sequence, even one that types a letter, and the modifiers are keys. */
  AllKeys: 8,
  /** With the key also the text it types. */
  Text: 16,
} as const

const ALL_FLAGS = 31
/** Flags that a program may put aside; a push on top of them drops the oldest (NFR-09). */
const MOST_SAVED = 16

type Parameters = readonly (number | number[])[]

/** A parameter that is missing or empty arrives as 0. */
const number = (parameters: Parameters, index: number): number => {
  const value = parameters[index]
  return typeof value === 'number' ? value : 0
}

/** The flags of one screen and those put aside. */
class FlagStack {
  current = 0
  private saved: number[] = []

  set(flags: number, mode: number): void {
    if (mode === 1) this.current = flags
    else if (mode === 2) this.current |= flags
    else if (mode === 3) this.current &= ~flags
  }

  push(flags: number): void {
    this.saved.push(this.current)
    if (this.saved.length > MOST_SAVED) this.saved.shift()
    this.current = flags
  }

  pop(count: number): void {
    const { saved } = this
    this.current = count > saved.length ? 0 : (saved[saved.length - count] ?? 0)
    saved.length = Math.max(0, saved.length - count)
  }

  clear(): void {
    this.current = 0
    this.saved = []
  }
}

/** Follows how the programs of a terminal want keys to be reported (KBD-01). */
export class KeyboardProtocol {
  private readonly buffer: Terminal['buffer']
  private readonly stacks = { normal: new FlagStack(), alternate: new FlagStack() }

  constructor({ parser, buffer }: Pick<Terminal, 'parser' | 'buffer'>, onReply: (reply: string) => void) {
    this.buffer = buffer
    const follow = (prefix: string, run: (parameters: Parameters) => void): void => {
      parser.registerCsiHandler({ prefix, final: 'u' }, (parameters) => {
        run(parameters)
        return true
      })
    }
    follow('=', (parameters) => { this.stack.set(number(parameters, 0) & ALL_FLAGS, number(parameters, 1) || 1) })
    follow('>', (parameters) => { this.stack.push(number(parameters, 0) & ALL_FLAGS) })
    follow('<', (parameters) => { this.stack.pop(number(parameters, 0) || 1) })
    follow('?', () => { onReply(`\x1b[?${this.flags}u`) })
    parser.registerEscHandler({ final: 'c' }, () => {
      this.forget()
      return false
    })
  }

  /** Whoever asked for them is gone. */
  forget(): void {
    this.stacks.normal.clear()
    this.stacks.alternate.clear()
  }

  /** Those of the screen that is shown: a full-screen program does not change them for the shell. */
  get flags(): number {
    return this.stack.current
  }

  private get stack(): FlagStack {
    return this.stacks[this.buffer.active.type]
  }
}
