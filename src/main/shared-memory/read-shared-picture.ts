import type { PictureFileRequest } from '@shared/ipc'
import type { NativeAddon } from '../native/native-addon'

export interface SharedPictureReaderOptions {
  /** The user allows it. */
  readonly isOn: () => boolean
  /** Null when the app was built without the addon. */
  readonly memory: Pick<NativeAddon, 'readSharedMemory' | 'unlinkSharedMemory'> | null
  /** Seconds. */
  readonly now: () => number
  readonly wait: (seconds: number) => Promise<void>
}

/** `path` is the name of the object. Bare pixels need a `size`. */
export type SharedPictureReader = (request: Pick<PictureFileRequest, 'path' | 'offset' | 'size' | 'isRaw'>) => Promise<Uint8Array | null>

/** Largest picture as it is sent (IMG-05). */
const MAX_BYTES = 32 * 1024 * 1024
/** macOS rounds the size of an object up to whole pages, of so many bytes at most. */
const PAGE = 16_384
/** The longest name that macOS has, in bytes. */
const MAX_NAME = 31
/** One slash at most, in front: programs leave it out as often as not, and to macOS these are two names. */
const NAME = /^\/?[^/\p{Cc}]+$/u
/**
 * What programs call the objects that they make for a terminal: icat and the diff of kitty (`icat-*` and `kdiff-img-*`,
 * with a slash since they use go-shm), and mpv (`/mpv-kitty-%p`).
 */
const MEANT_FOR_TERMINAL = /^(?:\/?(?:icat|kdiff-img)-[\w-]+|\/mpv-kitty-(?:0x)?[\da-f]+)$/
const PNG = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')
/** Seconds that every failure takes, so that it does not tell whether there is such an object. */
const LEAST = 0.1

const isName = (name: string): boolean => NAME.test(name) && Buffer.byteLength(name) <= MAX_NAME

/**
 * Reads the pictures that programs put into shared memory (IMG-12), once, and takes them away. The names come from
 * anywhere, also from other machines, and what is taken away is lost to whoever has made it. So only that goes which is
 * a picture for certain: it begins like a PNG, or it is called like the objects of a program that sends bare pixels and
 * has just the room for them. Whatever is wrong, the answer is null, after the same time.
 */
export function createSharedPictureReader({ isOn, memory, now, wait }: SharedPictureReaderOptions): SharedPictureReader {
  const read = ({ path: name, offset, size, isRaw }: Parameters<SharedPictureReader>[0]): Uint8Array | null => {
    if (memory === null || !isOn() || !isName(name)) return null
    // Any object would pass for some pixels. No program sends them from further on.
    if (isRaw && (!MEANT_FOR_TERMINAL.test(name) || size === 0 || offset !== 0)) return null
    const bytes = memory.readSharedMemory(name, MAX_BYTES + PAGE)
    if (bytes === null) return null
    const end = size === 0 ? bytes.length : offset + size
    if (end <= offset || end > bytes.length || end - offset > MAX_BYTES) return null
    const isPicture = isRaw ? bytes.length - end < PAGE : PNG.equals(bytes.subarray(offset, offset + PNG.length))
    // What cannot be taken away belongs to somebody else.
    if (!isPicture || !memory.unlinkSharedMemory(name)) return null
    return offset === 0 && end === bytes.length ? bytes : bytes.slice(offset, end)
  }

  return async (request) => {
    const from = now()
    const picture = read(request)
    if (picture === null) await wait(LEAST - (now() - from))
    return picture
  }
}
