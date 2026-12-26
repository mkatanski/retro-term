import { beforeEach, describe, expect, it } from 'vitest'
import { createSharedPictureReader, type SharedPictureReader } from './read-shared-picture'

const PAGE = 16_384
const LIMIT = 32 * 1024 * 1024
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

describe('IMG-12 pictures in shared memory', () => {
  let objects: Map<string, Uint8Array>
  let foreign: Set<string>
  let asked: [string, number][]
  let isOn: boolean
  let t: number
  /** Seconds that macOS takes for a copy. */
  let duration: number
  let read: SharedPictureReader

  /** As macOS makes it: rounded up to whole pages. */
  const share = (name: string, content: readonly number[], length = content.length): void => {
    const bytes = new Uint8Array(Math.ceil(length / PAGE) * PAGE)
    bytes.set(content)
    objects.set(name, bytes)
  }
  const png = (path: string, more: object = {}): Promise<Uint8Array | null> => read({ path, offset: 0, size: 0, isRaw: false, ...more })
  const raw = (path: string, size: number, offset = 0): Promise<Uint8Array | null> => read({ path, offset, size, isRaw: true })

  beforeEach(() => {
    objects = new Map()
    foreign = new Set()
    asked = []
    isOn = true
    t = 0
    duration = 0
    const time = {
      now: () => t,
      wait: (seconds: number) => {
        t += Math.max(0, seconds)
        return Promise.resolve()
      },
    }
    read = createSharedPictureReader({
      ...time,
      isOn: () => isOn,
      memory: {
        readSharedMemory: (name, most) => {
          asked.push([name, most])
          const bytes = objects.get(name)
          if (bytes !== undefined) t += duration
          return bytes === undefined || bytes.length > most ? null : bytes
        },
        unlinkSharedMemory: (name) => !foreign.has(name) && objects.delete(name),
      },
    })
  })

  it('IMG-12 reads a PNG once and takes it away', async () => {
    share('icat-a1b2', [...PNG, 1, 2, 3])
    expect((await png('icat-a1b2'))?.subarray(0, 11)).toEqual(new Uint8Array([...PNG, 1, 2, 3]))
    expect(objects.size).toBe(0)
    expect(await png('icat-a1b2')).toBeNull()
  })

  it('IMG-12 reads the part that is named, and no byte more', async () => {
    share('/two', [9, 9, ...PNG, 7, 8])
    const part = await png('/two', { offset: 2, size: 9 })
    expect(part).toEqual(new Uint8Array([...PNG, 7]))
    // What goes to the page is a copy of just that.
    expect(part?.buffer.byteLength).toBe(9)
  })

  it.each([
    ['icat of kitty', 'icat-MZXW6YTBOI'], ['icat since it writes a slash', '/icat-a1b2c3d4'], ['the diff of kitty', '/kdiff-img-a1b2c3d4'], ['mpv', '/mpv-kitty-0x14e00a000'],
  ])('IMG-12 reads the bare pixels of %s', async (_, name) => {
    share(name, [1, 2, 3, 4, 5, 6])
    expect(await raw(name, 6)).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6]))
    expect(objects.size).toBe(0)
  })

  it('IMG-12 reads bare pixels when there are as many as the object has room for', async () => {
    share('icat-big', [], 3 * PAGE + 1)
    expect((await raw('icat-big', 3 * PAGE + 1))?.length).toBe(3 * PAGE + 1)
    // To ask whether this works, icat makes an object of 3 bytes and gives the length of its name as the size.
    share('/icat-a1b2c3d4', [1, 2, 3])
    expect((await raw('/icat-a1b2c3d4', 14))?.subarray(0, 3)).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('IMG-12 NFR-09 takes bare pixels from no other object, for any would pass for some: another host could guess a name', async () => {
    for (const name of ['/theirs', '/PostgreSQL.1', 'icat', '/icat-', '/my-icat-1', '/icat-a.b', 'mpv-kitty-0x1', '/mpv-kitty-', '/mpv-kitty-main', '/kitty-1']) {
      share(name, [1, 2, 3])
      expect(await raw(name, 3), name).toBeNull()
      expect(objects.has(name), name).toBe(true)
    }
    expect(asked).toEqual([])
  })

  it('IMG-12 NFR-09 leaves alone what does not fit what was announced', async () => {
    share('/icat-1', [1, 2, 3], 5 * PAGE)
    for (const size of [0, 3, 3 * PAGE, 4 * PAGE, 5 * PAGE + 1]) expect(await raw('/icat-1', size), String(size)).toBeNull()
    // No program sends pixels from further on.
    expect(await raw('/icat-1', 5 * PAGE - 1, 1)).toBeNull()
    share('/theirs', [1, 2, 3], 5 * PAGE)
    expect(await png('/theirs')).toBeNull()
    expect(await png('/theirs', { offset: 5 * PAGE })).toBeNull()
    expect([...objects.keys()]).toEqual(['/icat-1', '/theirs'])
  })

  it('IMG-12 NFR-09 answers alike and after the same time, whether there is something or not', async () => {
    share('/theirs', [1, 2, 3], 2_000 * PAGE)
    share('/icat-1', [1, 2, 3], 2_000 * PAGE)
    share('/of-root', PNG)
    foreign.add('/of-root')
    // Copying takes time, and more for a larger one.
    duration = 0.03
    for (const request of [() => png('/theirs'), () => png('/missing'), () => png('/a/b'), () => png('/of-root'), () => raw('/icat-1', 3), () => raw('/icat-2', 3), () => raw('/theirs', 3)]) {
      const from = t
      expect(await request()).toBeNull()
      expect(t - from).toBeCloseTo(0.1)
    }
    isOn = false
    const from = t
    expect(await png('/theirs')).toBeNull()
    expect(t - from).toBeCloseTo(0.1)
  })

  it('IMG-12 does not hold up a picture', async () => {
    share('/a', PNG)
    await png('/a')
    expect(t).toBe(0)
  })

  it('IMG-12 shows nothing that it cannot take away', async () => {
    share('/of-root', PNG)
    foreign.add('/of-root')
    expect(await png('/of-root')).toBeNull()
  })

  it('IMG-12 IMG-05 reads at most 32 MB', async () => {
    share('/most', PNG, LIMIT)
    expect((await png('/most'))?.length).toBe(LIMIT)
    share('/more', PNG, LIMIT + 1)
    expect(await png('/more')).toBeNull()
    expect(await raw('/more', LIMIT + 1)).toBeNull()
    expect(objects.has('/more')).toBe(true)
    for (const [, most] of asked) expect(most).toBeLessThanOrEqual(LIMIT + PAGE)
  })

  it.each(['', '/', 'a/b', '/a/b', '//a', '/a\0b', 'a\nb', 'x'.repeat(32), 'ż'.repeat(16)])('IMG-12 does not even look for %j, which cannot be a name', async (name) => {
    expect(await png(name)).toBeNull()
    expect(asked).toEqual([])
  })

  it('IMG-12 takes the longest name that macOS has', async () => {
    share('x'.repeat(31), PNG)
    expect(await png('x'.repeat(31))).not.toBeNull()
  })

  it('IMG-12 IMG-11 reads nothing while the user does not allow it, or without the addon', async () => {
    share('/a', PNG)
    isOn = false
    expect(await png('/a')).toBeNull()
    expect(asked).toEqual([])
    expect(await createSharedPictureReader({ isOn: () => true, memory: null, now: () => 0, wait: () => Promise.resolve() })({ path: '/a', offset: 0, size: 0, isRaw: false })).toBeNull()
    expect(objects.size).toBe(1)
  })
})
