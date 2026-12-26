import { describe, expect, it } from 'vitest'
import { createTestSession } from './testing'

const hex = (text: string): string => Array.from(text, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('')
const ASK_SGR = '\x1bP$qm\x1b\\'

describe('TERM-12 DECRQSS', () => {
  it.each([
    ['', '0'],
    ['4:3', '0;4:3'],
    ['4', '0;4'], ['21', '0;4:2'], ['4:4', '0;4:4'], ['4:5', '0;4:5'], ['4:3;24', '0'], ['4:3;0', '0'],
    ['1;2;3;5;7;8;9;53', '0;1;2;3;5;7;8;9;53'],
    ['31;42', '0;31;42'], ['97;100', '0;97;100'], ['39;49', '0'],
    ['38;5;196;48:5:17', '0;38:5:196;48:5:17'], ['38;2;1;2;3;48:2::4:5:6', '0;38:2::1:2:3;48:2::4:5:6'],
    ['4:3;58:2::250:128:7', '0;4:3;58:2::250:128:7'], ['58;5;196', '0;58:5:196'], ['4:3;58:5:196;59', '0;4:3'],
  ])('after SGR %s says %s', async (sgr, expected) => {
    const { sent, feed } = createTestSession()
    await feed(`\x1b[${sgr}m${ASK_SGR}`)
    expect(sent).toEqual([`\x1bP1$r${expected}m\x1b\\`])
    // What was said brings the same attributes back.
    await feed(`\x1b[m\x1b[${expected}m${ASK_SGR}`)
    expect(sent[1]).toBe(sent[0])
  })

  it('does not take a link for a line', async () => {
    const { sent, feed } = createTestSession()
    await feed(`\x1b]8;;https://example.org\x07${ASK_SGR}\x1b[4:3m${ASK_SGR}`)
    expect(sent).toEqual(['\x1bP1$r0m\x1b\\', '\x1bP1$r0;4:3m\x1b\\'])
  })

  it('leaves other questions to the terminal', async () => {
    const { sent, feed } = createTestSession(20, 5)
    await feed('\x1b[2;4r\x1bP$qr\x1b\\\x1bP$q q\x1b\\\x1bP$qz\x1b\\')
    expect(sent).toEqual(['\x1bP1$r2;4r\x1b\\', expect.stringMatching(/^.P1\$r\d q.\\$/), '\x1bP0$r\x1b\\'])
  })
})

describe('TERM-12 XTGETTCAP', () => {
  it.each([
    ['TN', 'xterm-256color'],
    ['Co', '256'],
    ['RGB', '8/8/8'],
    ['Smulx', '\x1b[4:%p1%dm'],
    ['Setulc', '\x1b[58:2::%p1%{65536}%/%d:%p1%{256}%/%{255}%&%d:%p1%{255}%&%dm'],
  ])('knows %s', async (name, value) => {
    const { sent, feed } = createTestSession()
    await feed(`\x1bP+q${hex(name)}\x1b\\`)
    expect(sent).toEqual([`\x1bP1+r${hex(name)}=${hex(value)}\x1b\\`])
  })

  it('answers for each name by itself, in the letters of the question, and says what it does not know', async () => {
    const { sent, feed } = createTestSession()
    await feed(`\x1bP+q${hex('Co')};${hex('Ms').toUpperCase()};${hex('TN').toUpperCase()}\x1b\\`)
    expect(sent).toEqual([`\x1bP1+r${hex('Co')}=${hex('256')}\x1b\\`, '\x1bP0+r4D73\x1b\\', `\x1bP1+r${hex('TN').toUpperCase()}=${hex('xterm-256color')}\x1b\\`])
  })

  it.each(['', 'xyz', '4', '5\r\n', ';;'])('sends nothing back of what is no name: %j', async (names) => {
    const { sent, feed } = createTestSession()
    await feed(`\x1bP+q${names}\x1b\\`)
    expect(new Set(sent)).toEqual(new Set(['\x1bP0+r\x1b\\']))
  })

  it('NFR-09 one question gets few and short answers', async () => {
    const { sent, feed } = createTestSession()
    await feed(`\x1bP+q${'4D73;'.repeat(100_000)}\x1b\\\x1bP+q${'41'.repeat(100_000)}\x1b\\`)
    expect(sent.length).toBeLessThan(50)
    expect(sent.join('').length).toBeLessThan(1000)
  })
})
