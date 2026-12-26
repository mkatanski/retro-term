import { describe, expect, it } from 'vitest'
import { isFileName, isWord } from './look-up'

describe('isWord', () => {
  it.each(['dictionary', 'zażółć', "don't", '日本', 'é'])('APP-16 takes %j', (text) => {
    expect(isWord(text)).toBe(true)
  })
  it.each(['', 'two words', 'a1', 'a_b', 'a\n', 'a\x1b', 'a.b', 'a'.repeat(65)])('APP-16 refuses %j', (text) => {
    expect(isWord(text)).toBe(false)
  })
})

describe('isFileName', () => {
  it.each(['notes.txt', 'my file', '/etc/hosts', '~/x', '../x', '.zshrc', 'a:12:3', 'zażółć'])('APP-16 takes %j', (text) => {
    expect(isFileName(text)).toBe(true)
  })
  it.each(['', '.', '..', '../..', '/', '~', '~/', 'a\0b', 'a\nb', 'a\x1b[0m', 'a'.repeat(1025)])('APP-16 refuses %j', (text) => {
    expect(isFileName(text)).toBe(false)
  })
})
