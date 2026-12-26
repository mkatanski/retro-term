import type { PictureFileRequest } from '@shared/ipc'
import { describe, expect, it, vi } from 'vitest'
import { parseKittyControl } from './kitty-control'
import { createPictureFiles } from './picture-files'
import { pngHeader } from './testing'

const path = (name: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(name)
const FAILURE = { error: 'EBADF:Failed to read image file' }

function desk({ isOn = true, hasMemory = true, content = pngHeader(20, 10), takes = 0 }: { isOn?: boolean; hasMemory?: boolean; content?: Uint8Array<ArrayBuffer> | null; takes?: number } = {}) {
  const clock = { time: 100 }
  const read = vi.fn<(request: PictureFileRequest) => Promise<Uint8Array<ArrayBuffer> | null>>(() => {
    // Never, as far as anybody can tell.
    if (takes === Infinity) return new Promise(() => undefined)
    clock.time += takes
    return Promise.resolve(content)
  })
  const wait = (seconds: number): Promise<void> => new Promise((resolve) => {
    setTimeout(() => {
      // The deadline of a read that was in time comes to nobody.
      if (seconds < 2 || takes === Infinity) clock.time += Math.max(0, seconds)
      resolve()
    }, seconds < 2 ? 0 : 5)
  })
  return { read, clock, files: createPictureFiles({ isOn: () => isOn, hasMemory, read, now: () => clock.time, wait }) }
}

describe('files of pictures, as the page sees them (IMG-11)', () => {
  it('asks main for the file and takes it like a picture that was sent', async () => {
    const { files, read } = desk()
    const outcome = await files.read(parseKittyControl('f=100,t=t,S=26,O=3'), path('/tmp/za żółć.png'))
    expect(outcome).toMatchObject({ source: { width: 20, height: 10, bytes: 26 } })
    expect(read).toHaveBeenCalledWith({ path: '/tmp/za żółć.png', offset: 3, size: 26, kind: 'temporary', isRaw: false })
    await files.read(parseKittyControl('t=f,s=2,v=2'), path('/tmp/x'))
    expect(read).toHaveBeenLastCalledWith({ path: '/tmp/x', offset: 0, size: 0, kind: 'file', isRaw: true })
  })

  it('IMG-12 asks for shared memory by its name, and says how much of it bare pixels take, since macOS rounds its size up', async () => {
    const { files, read } = desk()
    const ask = async (header: string): Promise<unknown> => {
      await files.read(parseKittyControl(header), path('icat-1'))
      return read.mock.lastCall?.[0]
    }
    expect(await ask('f=100,t=s')).toEqual({ path: 'icat-1', offset: 0, size: 0, kind: 'memory', isRaw: false })
    expect(await ask('f=24,t=s,s=5,v=3')).toMatchObject({ size: 45, kind: 'memory', isRaw: true })
    expect(await ask('f=32,t=s,s=5,v=3')).toMatchObject({ size: 60 })
    expect(await ask('f=32,t=s,s=5,v=3,S=70')).toMatchObject({ size: 70 })
    // Nobody but the program knows how long they are when they are packed.
    expect(await ask('f=32,t=s,s=5,v=3,o=z')).toMatchObject({ size: 0 })
    expect(await ask('f=32,t=t,s=5,v=3')).toMatchObject({ size: 0, kind: 'temporary' })
  })

  it('answers every failure alike and as slowly, whatever is wrong', async () => {
    for (const [content, header] of [[null, 'f=100,t=f'], [new Uint8Array(500), 'f=100,t=f'], [new Uint8Array(3), 'f=32,s=1,v=1,t=f']] as const) {
      const { files, clock } = desk({ content })
      expect(await files.read(parseKittyControl(header), path('/tmp/a.png'))).toEqual(FAILURE)
      expect(clock.time).toBeCloseTo(100.1)
    }
    const { files, read } = desk()
    read.mockRejectedValue(new Error('gone'))
    expect(await files.read(parseKittyControl('f=100,t=f'), path('/tmp/a.png'))).toEqual(FAILURE)
    expect(await files.read(parseKittyControl('f=100,t=f'), new Uint8Array([0x2f, 0xff]))).toEqual(FAILURE)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('says beforehand what does not depend on the file', () => {
    const { files } = desk()
    const refusal = (header: string): string | null => files.refusal(parseKittyControl(header))
    expect(refusal('f=100,t=f')).toBeNull()
    expect(refusal('f=100,t=d')).toBeNull()
    expect(refusal('f=100,t=s')).toBeNull()
    expect(desk({ hasMemory: false }).files.refusal(parseKittyControl('f=100,t=s'))).toBe('EINVAL:unsupported medium')
    expect(refusal('f=100,t=ff')).toBe('EINVAL:unsupported medium')
    expect(refusal('f=99,t=f')).toBe('EINVAL:unknown format')
    expect(refusal('f=24,t=t,s=5000,v=1')).toBe('EINVAL:invalid image dimensions')
    for (const medium of ['f', 't', 's']) expect(desk({ isOn: false }).files.refusal(parseKittyControl(`f=100,t=${medium}`))).toBe('EINVAL:unsupported medium')
  })

  it('NFR-09: gives up after two seconds', async () => {
    const { files, clock } = desk({ takes: Infinity })
    expect(await files.read(parseKittyControl('f=100,t=f'), path('/Volumes/gone/a.png'))).toEqual(FAILURE)
    expect(clock.time).toBeCloseTo(102)
  })

  it('NFR-09: does not even look any more once a program has held its output up for three seconds', async () => {
    const { files, read, clock } = desk({ content: null })
    const ask = () => files.read(parseKittyControl('f=100,t=f'), path('/tmp/a.png'))
    for (let count = 0; count < 200; count += 1) expect(await ask()).toEqual(FAILURE)
    expect(read.mock.calls.length).toBeGreaterThan(20)
    expect(read.mock.calls.length).toBeLessThan(45)
    const looks = read.mock.calls.length
    clock.time += 20
    await ask()
    expect(read).toHaveBeenCalledTimes(looks + 1)
  })
})
