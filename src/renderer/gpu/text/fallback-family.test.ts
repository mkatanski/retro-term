import { describe, expect, it } from 'vitest'
import { fallbackFamily, isPrivateUse } from './fallback-family'

describe('TEXT-04 fonts for what VT323 does not have', () => {
  it.each(['\ue0a0', '\uf179', '\u{f0001}', '\u{10fffd}'])('looks for the icon %j in Nerd Fonts first', (icon) => {
    expect(isPrivateUse(icon)).toBe(true)
    expect(fallbackFamily(icon)).toMatch(/^"Symbols Nerd Font Mono", .*"SF Mono", Menlo, monospace$/)
  })

  it.each(['A', 'ż', '漢', '🙂', '→', 'e\u0301'])('leaves %j to the fonts of the system', (text) => {
    expect(isPrivateUse(text)).toBe(false)
    expect(fallbackFamily(text)).toBe('"SF Mono", Menlo, monospace')
  })
})
