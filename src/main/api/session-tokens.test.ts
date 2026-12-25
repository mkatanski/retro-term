import { describe, expect, it } from 'vitest'
import { SessionTokens } from './session-tokens'

describe('API-02 a token for each shell', () => {
  it('leads back to its shell and to no other', () => {
    const tokens = new SessionTokens()
    const [one, two] = [tokens.issue('one'), tokens.issue('two')]
    expect(one).toMatch(/^[\w-]{43}$/)
    expect(one).not.toBe(two)
    expect(tokens.find(one)).toBe('one')
    expect(tokens.find(two)).toBe('two')
  })

  it('knows nothing that is not a token', () => {
    const tokens = new SessionTokens()
    const token = tokens.issue('one')
    for (const wrong of ['', 'one', token.slice(1), `${token}A`, token.toLowerCase(), 'ż'.repeat(43)]) expect(tokens.find(wrong)).toBeNull()
  })

  it('ends with the shell', () => {
    const tokens = new SessionTokens()
    const token = tokens.issue('one')
    tokens.revoke('one')
    tokens.revoke('never there')
    expect(tokens.find(token)).toBeNull()
  })
})
