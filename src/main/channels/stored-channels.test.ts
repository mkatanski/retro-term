import { describe, expect, it } from 'vitest'
import { NO_CHANNELS, sanitizeChannels } from './stored-channels'

const one = { number: 1, shell: '/bin/zsh', folder: '/tmp' }
const four = { number: 4, shell: '/opt/homebrew/bin/fish', folder: '/Users/me/Żółw & co' }

describe('sanitizeChannels', () => {
  it('APP-17 keeps what was stored, by number', () => {
    expect(sanitizeChannels({ open: [four, one], shown: 4 })).toEqual({ open: [one, four], shown: 4 })
    expect(sanitizeChannels(NO_CHANNELS)).toEqual(NO_CHANNELS)
  })

  it('APP-18 is empty for everything that holds no channel', () => {
    for (const junk of [
      undefined, null, 'x', 4, [], [one], {}, { open: null }, { open: 'all' }, { open: { 0: one } }, { open: [null, 7, 'x', [], {}] },
      { open: [{ ...one, number: 0 }, { ...one, number: 9 }, { ...one, number: 1.5 }, { ...one, number: '1' }], shown: 1 },
    ]) expect(sanitizeChannels(junk), JSON.stringify(junk)).toEqual(NO_CHANNELS)
  })

  it('APP-18 a damaged part costs only itself: the shell is then the chosen one, the folder the home directory', () => {
    for (const shell of [undefined, 7, 'zsh', '/bin/\u0007zsh', `/${'x'.repeat(1024)}`]) {
      expect(sanitizeChannels({ open: [{ ...one, shell }], shown: 1 })).toEqual({ open: [{ ...one, shell: '' }], shown: 1 })
    }
    // The start must not look for other machines because some output named a folder there.
    for (const folder of [undefined, 7, 'tmp', '/nul\0', `/${'x'.repeat(1024)}`, '/net/server/share', '//net/server', '/./net/server', '/tmp/../net/server', '/home/x']) {
      expect(sanitizeChannels({ open: [{ ...one, folder }], shown: 1 })).toEqual({ open: [{ ...one, folder: null }], shown: 1 })
    }
    expect(sanitizeChannels({ open: [null, four, 'x'], shown: 4 })).toEqual({ open: [four], shown: 4 })
  })

  it('has each number once, the first one', () => {
    expect(sanitizeChannels({ open: [one, { ...one, folder: '/usr' }], shown: 1 })).toEqual({ open: [one], shown: 1 })
    const many = Array.from({ length: 1_000 }, (_, index) => ({ ...one, number: (index % 8) + 1 }))
    expect(sanitizeChannels({ open: many, shown: 1 }).open.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('shows one that is there', () => {
    for (const shown of [undefined, 2, '4', Number.NaN]) expect(sanitizeChannels({ open: [four, one], shown }).shown).toBe(1)
  })

  it('APP-18 lets nothing else through', () => {
    const more = { title: 'secret', command: 'secret', env: { A: 'secret' } }
    expect(sanitizeChannels({ open: [{ ...one, ...more }], shown: 1, ...more })).toEqual({ open: [one], shown: 1 })
  })
})
