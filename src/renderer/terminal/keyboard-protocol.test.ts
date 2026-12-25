import { describe, expect, it } from 'vitest'
import { KeyboardFlag } from './keyboard-protocol'
import { createTestSession } from './testing'

const setup = () => {
  const test = createTestSession()
  return { ...test, flags: () => test.session.modes.keyboardFlags }
}

describe('KBD-01 what programs ask of the keyboard', () => {
  it('starts with none, and says so', async () => {
    const { feed, sent, flags } = setup()
    expect(flags()).toBe(0)
    await feed('\x1b[?u')
    expect(sent).toEqual(['\x1b[?0u'])
  })

  it('sets, adds and removes flags', async () => {
    const { feed, sent, flags } = setup()
    await feed('\x1b[=5u')
    expect(flags()).toBe(KeyboardFlag.Disambiguate | KeyboardFlag.Alternates)
    await feed('\x1b[=2;2u')
    expect(flags()).toBe(7)
    await feed('\x1b[=5;3u')
    expect(flags()).toBe(2)
    await feed('\x1b[=8;1u\x1b[?u')
    expect(sent).toEqual(['\x1b[?8u'])
    await feed('\x1b[=1;4u')
    expect(flags(), 'a mode that does not exist').toBe(8)
    await feed('\x1b[=u')
    expect(flags()).toBe(0)
  })

  it('keeps to the flags there are', async () => {
    const { feed, flags } = setup()
    await feed('\x1b[=255u')
    expect(flags()).toBe(31)
    await feed('\x1b[>4096u')
    expect(flags()).toBe(0)
  })

  it('pushes and pops, one or several at a time', async () => {
    const { feed, flags } = setup()
    await feed('\x1b[=4u\x1b[>1u')
    expect(flags()).toBe(1)
    await feed('\x1b[>u')
    expect(flags()).toBe(0)
    await feed('\x1b[>3u\x1b[<u')
    expect(flags()).toBe(0)
    await feed('\x1b[<2u')
    expect(flags()).toBe(4)
  })

  it('popping more than there is leaves none', async () => {
    const { feed, flags } = setup()
    await feed('\x1b[=4u\x1b[>1u\x1b[<2147483647u')
    expect(flags()).toBe(0)
  })

  it('NFR-09 remembers 16 and forgets the oldest', async () => {
    const { feed, flags } = setup()
    for (let index = 0; index <= 20; index += 1) await feed(`\x1b[>${index}u`)
    await feed('\x1b[<15u')
    expect(flags()).toBe(5)
    await feed('\x1b[<u')
    expect(flags()).toBe(4)
    await feed('\x1b[<u')
    expect(flags()).toBe(0)
  })

  it('the alternate screen has flags of its own', async () => {
    const { feed, flags } = setup()
    await feed('\x1b[>1u\x1b[?1049h')
    expect(flags()).toBe(0)
    await feed('\x1b[>31u\x1b[?1049l')
    expect(flags()).toBe(1)
    await feed('\x1b[?1049h')
    expect(flags()).toBe(31)
  })

  it('a full reset clears both screens', async () => {
    const { feed, flags } = setup()
    await feed('\x1b[>1u\x1b[?1049h\x1b[>31u\x1bc')
    expect(flags()).toBe(0)
    await feed('\x1b[?1049h')
    expect(flags()).toBe(0)
  })

  it('the end of a command takes along what it asked for, and an empty prompt leaves what the shell asked for', async () => {
    const { feed, flags } = setup()
    await feed('\x1b]133;C\x07\x1b[>31u')
    expect(flags()).toBe(31)
    await feed('\x1b]133;D;137\x07\x1b]133;A\x07')
    expect(flags()).toBe(0)
    await feed('\x1b[=5u\x1b]133;D\x07\x1b]133;A\x07')
    expect(flags()).toBe(5)
  })

  it('leaves restoring the cursor alone, which ends in u as well', async () => {
    const { session, frame } = setup()
    await frame('ab\x1b[s\r\ncd\x1b[uX')
    expect(session.grid.chars.slice(0, 3)).toEqual(['a', 'b', 'X'])
  })
})
