import { describe, expect, it } from 'vitest'
import { createTestSession } from '../terminal/testing'
import { typePaths } from './dropped-files'

describe('typePaths', () => {
  it('INPUT-12 types each path as a word with a blank behind it, and runs nothing', () => {
    const { session, sent } = createTestSession()
    expect(typePaths(['/tmp/a', "/tmp/it's $HOME"], 'zsh', session)).toBe(true)
    expect(sent).toEqual(["/tmp/a '/tmp/it'\\''s $HOME' "])
  })

  it('INPUT-12 goes the way of a paste', async () => {
    const { session, sent, feed } = createTestSession()
    await feed('\x1b[?2004h')
    typePaths(['/tmp/a b'], 'zsh', session)
    expect(sent).toEqual(["\x1b[200~'/tmp/a b' \x1b[201~"])
  })

  it('INPUT-12 leaves out what the shell cannot be told, and says so', () => {
    const { session, sent } = createTestSession()
    expect(typePaths(['/tmp/a\nb', '/tmp/c'], 'dash', session)).toBe(false)
    expect(sent).toEqual(['/tmp/c '])
    expect(typePaths(['/tmp/a\nb'], 'dash', session)).toBe(false)
    expect(sent).toHaveLength(1)
  })

  it('INPUT-12 what is not on the disk has no path', () => {
    const { session, sent } = createTestSession()
    expect(typePaths([''], 'zsh', session)).toBe(false)
    expect(sent).toEqual([])
  })
})
