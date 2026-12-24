import { describe, expect, it } from 'vitest'
import { isTrustedSender } from './trusted-sender'

describe('NFR-06 isTrustedSender', () => {
  const ORIGIN = 'retro-term://app'

  it('accepts the main frame of our own page only', () => {
    const main = { origin: ORIGIN, parent: null }
    expect(isTrustedSender({ senderFrame: main }, ORIGIN)).toBe(true)
    expect(isTrustedSender({ senderFrame: { origin: ORIGIN, parent: main } }, ORIGIN)).toBe(false)
    expect(isTrustedSender({ senderFrame: { origin: 'https://example.com', parent: null } }, ORIGIN)).toBe(false)
    expect(isTrustedSender({ senderFrame: { origin: 'null', parent: null } }, ORIGIN)).toBe(false)
    expect(isTrustedSender({ senderFrame: null }, ORIGIN)).toBe(false)
  })
})
