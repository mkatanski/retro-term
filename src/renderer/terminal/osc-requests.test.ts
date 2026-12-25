import { describe, expect, it } from 'vitest'
import { createTestSession } from './testing'

const encode = (text: string): string => Buffer.from(text).toString('base64')

describe('what programs ask for with OSC', () => {
  it('SHELL-09 the folder is the last one reported, and none once something else is', async () => {
    const { session, feed } = createTestSession()
    expect(session.folder).toBeNull()
    await feed('\x1b]7;file://mac/tmp\x07')
    expect(session.folder).toEqual({ host: 'mac', path: '/tmp' })
    await feed('\x1b]7;file://server/home/me\x1b\\')
    expect(session.folder).toEqual({ host: 'server', path: '/home/me' })
    await feed('\x1b]7;\x07')
    expect(session.folder).toBeNull()
  })

  it('CLIP-01 hands on what is to be copied, and never answers a query', async () => {
    const { session, feed, sent } = createTestSession()
    const copied: string[] = []
    session.onClipboard((encoded) => copied.push(encoded))
    await feed(`\x1b]52;c;${encode('one')}\x07\x1b]52;c;?\x07\x1b]52;;?\x1b\\\x1b]52;p;${encode('two')}\x1b\\`)
    expect(copied).toEqual([encode('one'), encode('two')])
    expect(sent).toEqual([])
  })
})
