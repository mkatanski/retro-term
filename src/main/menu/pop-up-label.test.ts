import { describe, expect, it } from 'vitest'
import { quotedLabel } from './pop-up-label'

describe('quotedLabel', () => {
  it('APP-16 names what it is about', () => {
    expect(quotedLabel('Look Up', 'zażółć')).toBe('Look Up "zażółć"')
  })

  it('APP-16 keeps both ends of a long name, for the type of a file is at its end', () => {
    const label = quotedLabel('Quick Look', `${'long '.repeat(30)}name.txt`)
    expect(label).toMatch(/^Quick Look "long long .*….*name\.txt"$/)
    expect(label.length).toBeLessThan(60)
  })

  it('APP-16 cuts no letter in two', () => {
    expect(quotedLabel('Quick Look', '😀'.repeat(60)).isWellFormed()).toBe(true)
  })

  it('APP-16 a name cannot turn the direction of the label', () => {
    expect(quotedLabel('Quick Look', 'a\u202etxt.exe\u2066\u2028b')).toBe('Quick Look "atxt.exeb"')
  })
})
