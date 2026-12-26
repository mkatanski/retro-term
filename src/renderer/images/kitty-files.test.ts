import type { PictureFileRequest } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import { createPictureFiles } from './picture-files'
import { AT_ONCE, base64, pngHeader, setUp, settle, type PictureSession } from './testing'

const ESC = '\x1b'
const ST = `${ESC}\\`
const reply = (text: string): string => `${ESC}_G${text}${ST}`
const named = (control: string, path = '/tmp/a.png'): string => `${ESC}_G${control};${base64(new TextEncoder().encode(path))}${ST}`

interface Disk {
  readonly test: PictureSession
  readonly asked: PictureFileRequest[]
  /** Ends the reading that waits. */
  readonly answer: (bytes: Uint8Array<ArrayBuffer> | null) => Promise<void>
}

function setUpDisk(isOn = true): Disk {
  const asked: PictureFileRequest[] = []
  const waiting: ((bytes: Uint8Array<ArrayBuffer> | null) => void)[] = []
  const files = createPictureFiles({
    isOn: () => isOn, hasMemory: false, now: () => 0,
    read: (request) => new Promise((resolve) => {
      asked.push(request)
      waiting.push(resolve)
    }),
    // The deadline never comes, and everything else at once.
    wait: (seconds) => (seconds > 1 ? new Promise(() => undefined) : Promise.resolve()),
  })
  return {
    test: setUp({ files }), asked,
    answer: async (bytes) => {
      waiting.shift()?.(bytes)
      await settle()
    },
  }
}

describe('kitty pictures from files (IMG-11)', () => {
  it('shows what is in the file, answers, and lets the text behind it wait until then', async () => {
    const { test, asked, answer } = setUpDisk()
    const written: string[] = []
    test.layer.receive(`before${named('a=T,i=5,f=100,t=t,S=60,O=2')}behind`, (text) => { written.push(text) })
    test.layer.receive(' and more', (text) => { written.push(text) })
    expect(asked).toEqual([{ path: '/tmp/a.png', offset: 2, size: 60, kind: 'temporary', isRaw: false }])
    expect(written.join('')).toBe('')
    await answer(pngHeader(100, 60))
    expect(written.join('')).toMatch(/^before[^]*behind and more$/)
    expect(written.join('')).not.toContain('a.png')
    test.session.write(written.join(''))
    await settle()
    expect(test.sent).toEqual([reply('i=5;OK')])
    expect(test.see(AT_ONCE)).toHaveLength(1)
  })

  it('takes frames and bare pixels from files, too', async () => {
    const { test, asked, answer } = setUpDisk()
    for (const control of ['a=t,i=5,f=24,t=f,s=2,v=1', 'a=f,i=5,f=32,t=t,s=2,v=1']) test.layer.receive(named(control, '/tmp/tty-graphics-protocol'), (text) => { test.session.write(text) })
    await answer(new Uint8Array(6))
    await answer(new Uint8Array(8))
    expect(asked.map(({ kind, isRaw }) => [kind, isRaw])).toEqual([['file', true], ['temporary', true]])
    expect(test.sent).toEqual([reply('i=5;OK'), reply('i=5;OK')])
  })

  it('answers the same for a file that is not there and for one that holds something else', async () => {
    const { test, answer } = setUpDisk()
    for (const bytes of [null, new Uint8Array(100), new Uint8Array(0)]) {
      test.layer.receive(named('a=q,i=5,f=100,t=f'), (text) => { test.session.write(text) })
      await answer(bytes)
      await settle()
    }
    expect(test.sent).toEqual(Array.from({ length: 3 }, () => reply('i=5;EBADF:Failed to read image file')))
  })

  it('refuses files while the user has them off, and shared memory where the app cannot read it, without asking for them (IMG-12)', async () => {
    for (const [isOn, mediums] of [[false, 'fts'], [true, 's']] as const) {
      const { test, asked } = setUpDisk(isOn)
      for (const medium of mediums) await test.feed(named(`a=T,i=5,f=100,t=${medium}`))
      expect(test.sent).toEqual(Array.from(mediums, () => reply('i=5;EINVAL:unsupported medium')))
      expect(asked).toEqual([])
    }
  })

  it('says to a program that asks for features whether files are read (IMG-13)', async () => {
    for (const [isOn, answer] of [[true, 'i=31,e=T,t=f,U=1;OK'], [false, 'i=31,e=T,U=1;OK']] as const) {
      const { test } = setUpDisk(isOn)
      await test.feed(`${ESC}_Ga=q,i=31,e=T,t=f,U=1${ST}`)
      expect(test.sent).toEqual([reply(answer)])
    }
  })

  it('forgets what it waits for when its channel closes', async () => {
    const { test, answer } = setUpDisk()
    const written: string[] = []
    test.layer.receive(`${named('a=T,i=5,f=100,t=f')}behind`, (text) => { written.push(text) })
    test.layer.dispose()
    await answer(pngHeader(100, 60))
    expect(written.join('')).not.toContain('behind')
    expect(test.sent).toEqual([])
  })
})
