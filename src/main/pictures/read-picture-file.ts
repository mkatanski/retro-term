import { constants, type Stats } from 'node:fs'
import { lstat, open, realpath, unlink, type FileHandle } from 'node:fs/promises'
import { sep } from 'node:path'
import type { PictureFileRequest } from '@shared/ipc'
import { followPath, isOffLimits, plainPath } from '../files/follow-path'
import { createQueue } from './queue'

export interface PictureReaderOptions {
  /** The user allows it. */
  readonly isOn: () => boolean
  readonly temporaryFolders: readonly string[]
}

export type ReadPictureFile = (request: PictureFileRequest) => Promise<Uint8Array | null>

/** Largest picture as it is sent (IMG-05). */
const MAX_BYTES = 32 * 1024 * 1024
/** How every PNG begins: the only pictures there are in files, besides bare pixels. */
const PNG = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')
/** Files that are read at the same time, and requests that wait: a disk that sleeps must not hold up everything else. */
const AT_ONCE = 2
const MOST_WAITING = 16
/** What programs write into the names of files that they make for a terminal. */
const MARK = 'tty-graphics-protocol'
/** Of macOS, unknown to Node: fails when any part of the path is a symbolic link. */
const O_NOFOLLOW_ANY = 0x20000000
/** Does not wait for the other end of a pipe, and does not make a terminal that of this process. */
const HOW = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY | O_NOFOLLOW_ANY

/** Named for a terminal, the file or the folder that it is in. */
const isMeantForTerminal = (path: string): boolean => path.split(sep).slice(-2).some((name) => name.includes(MARK))

const isSame = (a: Stats, b: Stats): boolean => a.dev === b.dev && a.ino === b.ino

/** Exactly so many bytes from there on; null when there are fewer. */
async function readBytes(file: FileHandle, offset: number, length: number): Promise<Uint8Array | null> {
  const bytes = new Uint8Array(length)
  let used = 0
  while (used < length) {
    const { bytesRead } = await file.read(bytes, used, length - used, offset + used)
    if (bytesRead === 0) return null
    used += bytesRead
  }
  return bytes
}

async function isPicture(file: FileHandle, offset: number): Promise<boolean> {
  const beginning = await readBytes(file, offset, PNG.length)
  return beginning !== null && PNG.equals(beginning)
}

/** The file at this very path, when it is one that may be opened: merely opening some others does something. */
async function readAt(path: string, { offset, size, isRaw }: PictureFileRequest): Promise<{ readonly bytes: Uint8Array; readonly stats: Stats } | null> {
  if (!(await lstat(path)).isFile()) return null
  const file = await open(path, HOW)
  try {
    // What counts is what was opened: there may be something else at the path by now.
    const stats = await file.stat()
    const length = size === 0 ? stats.size - offset : size
    if (!stats.isFile() || length < 1 || length > MAX_BYTES || offset + length > stats.size) return null
    // Nothing else leaves this process, and a long file that is no picture is refused as fast as one that is not there.
    if (!isRaw && !(await isPicture(file, offset))) return null
    const bytes = await readBytes(file, offset, length)
    return bytes === null ? null : { bytes, stats }
  } finally {
    await file.close()
  }
}

/** Deletes a file that was read, unless there is another one in its place. */
const discard = (path: string, stats: Stats): Promise<void> =>
  lstat(path).then((now) => (isSame(stats, now) ? unlink(path) : undefined)).catch(() => undefined)

/**
 * Reads the pictures that programs name instead of sending them (IMG-11). The names come from anywhere, also from other
 * machines: whatever is wrong with a file, the answer is null, and nobody learns more.
 */
export function createPictureReader({ isOn, temporaryFolders }: PictureReaderOptions): ReadPictureFile {
  const queue = createQueue({ atOnce: AT_ONCE, mostWaiting: MOST_WAITING })

  const isInTemporaryFolder = async (path: string): Promise<boolean> => {
    for (const folder of temporaryFolders) {
      const resolved = await realpath(folder).catch(() => null)
      if (resolved !== null && path.startsWith(resolved + sep)) return true
    }
    return false
  }

  const read = async (request: PictureFileRequest): Promise<Uint8Array | null> => {
    const named = plainPath(request.path)
    if (!isOn() || named === null || isOffLimits(named)) return null
    const path = await followPath(named)
    // Every file passes for some pixels, so the answer to such a request would tell which files there are, and their size.
    if (path === null || (request.isRaw && !isMeantForTerminal(path))) return null
    const found = await readAt(path, request)
    if (found === null) return null
    if (request.kind === 'temporary' && path.includes(MARK) && await isInTemporaryFolder(path)) await discard(path, found.stats)
    return found.bytes
  }

  return (request) => queue(() => read(request).catch(() => null)) ?? Promise.resolve(null)
}
