import { describe, expect, it } from 'vitest'
import { createBootSequence } from './boot-sequence'

const INFO = { version: '0.1.0', shell: 'zsh', cols: 80, rows: 24, gpu: 'apple metal-3' }

const ESC = '\u001b'

/** The text without its SGR sequences. */
const plain = (text: string): string =>
  text
    .split(ESC)
    .map((part, index) => (index === 0 ? part : part.replace(/^\[[0-9;]*m/, '')))
    .join('')

describe('boot sequence (FX-01)', () => {
  it('lasts about two seconds', () => {
    const { duration } = createBootSequence(INFO)
    expect(duration).toBeGreaterThan(1.4)
    expect(duration).toBeLessThanOrEqual(2)
  })

  it('types itself out, only ever adding to what is there', () => {
    const boot = createBootSequence(INFO)
    expect(boot.textUntil(0)).toBe('')
    let previous = ''
    let steps = 0
    for (let elapsed = 0; elapsed <= boot.duration; elapsed += 0.02) {
      const text = boot.textUntil(elapsed)
      expect(text.startsWith(previous)).toBe(true)
      if (text !== previous) steps += 1
      previous = text
    }
    expect(steps).toBeGreaterThan(5)
    expect(boot.textUntil(boot.duration)).toBe(boot.textUntil(99))
    expect(boot.textUntil(99).endsWith('\r\n')).toBe(true)
  })

  it('reports the real facts in terse capitals', () => {
    const text = plain(createBootSequence(INFO).textUntil(9))
    for (const fact of ['RETRO-TERM', '0.1.0', 'ZSH', '80 X 24', 'APPLE METAL-3']) expect(text).toContain(fact)
    expect(text).toBe(text.toUpperCase())
    expect(text).not.toMatch(/WEYLAND|YUTANI|MOTHER|MU\/TH|NOSTROMO|SEEGSON|APOLLO|HAL/)
  })

  it('uses only CR LF and simple SGR', () => {
    const text = createBootSequence(INFO).textUntil(9)
    const rest = [...plain(text).replaceAll('\r\n', '')]
    expect(rest.filter((char) => char < ' ' || char === '\u007f')).toEqual([])
  })

  it.each([20, 32, 40, 120])('fits %s columns', (cols) => {
    const text = plain(createBootSequence({ ...INFO, cols, gpu: 'a very long graphics adapter description indeed' }).textUntil(9))
    for (const line of text.split('\r\n')) expect(line.length).toBeLessThan(cols)
  })

  it('does not pass control characters from its input to the terminal', () => {
    const text = createBootSequence({ ...INFO, shell: 'zsh\u001b]0;pwn\u0007', gpu: '' }).textUntil(9)
    expect(text).not.toContain('\u001b]')
    expect(text).not.toContain('\u0007')
    expect(plain(text)).toContain('UNLISTED')
  })
})
