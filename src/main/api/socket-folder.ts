import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmdirSync, rmSync, utimesSync } from 'node:fs'
import { dirname, join } from 'node:path'

const PREFIX = 'retro-term-api-'
/** mkdtemp puts six letters or digits behind the number of the process. */
const OURS = /^retro-term-api-(\d+)-[A-Za-z0-9]{6}$/
const SOCKET = 's'
/** What macOS has room for: 104 bytes, of which the last is a zero. */
const MAX_PATH_BYTES = 103

/** Makes a folder that only the user can look into and returns where the socket goes, or null when there is no place for it. */
export function createSocketFolder(parents: readonly string[]): string | null {
  for (const parent of parents) {
    const start = join(parent, `${PREFIX}${process.pid}-`)
    if (Buffer.byteLength(join(`${start}XXXXXX`, SOCKET)) > MAX_PATH_BYTES) continue
    try {
      const folder = mkdtempSync(start)
      chmodSync(folder, 0o700)
      return join(folder, SOCKET)
    } catch {
      // The next one may do.
    }
  }
  return null
}

/**
 * The folder may have been cleared away while nobody listened. Its path stays, because shells know it. False when
 * somebody else has put something there meanwhile: whoever owns the folder can take the place of the socket.
 */
export function reopenSocketFolder(socket: string, uid = process.getuid?.() ?? -1): boolean {
  const folder = dirname(socket)
  try {
    mkdirSync(folder, { mode: 0o700 })
  } catch {
    // It is still there, or the check below says what is wrong.
  }
  const found = lstatSync(folder, { throwIfNoEntry: false })
  return found?.isDirectory() === true && found.uid === uid && (found.mode & 0o077) === 0
}

/** Takes nothing along that is not ours: a folder with anything else in it stays. */
export function removeSocketFolder(socket: string): void {
  try {
    rmSync(socket, { force: true })
    rmdirSync(dirname(socket))
  } catch {
    // Already gone, or not empty.
  }
}

/** macOS clears its temporary folder every night of what has not been touched for three days. */
export function keepFresh(socket: string): void {
  const now = new Date()
  try {
    utimesSync(dirname(socket), now, now)
    utimesSync(socket, now, now)
  } catch {
    // Turned off just now.
  }
}

export interface StaleCheck {
  readonly uid: number
  readonly isAlive: (pid: number) => boolean
}

/** An app that crashed could not clean up after itself. */
export function removeStaleFolders(parents: readonly string[], { uid, isAlive }: StaleCheck): void {
  for (const parent of parents) {
    for (const name of namesIn(parent)) {
      const pid = Number(OURS.exec(name)?.[1] ?? Number.NaN)
      if (Number.isNaN(pid) || isAlive(pid)) continue
      const folder = join(parent, name)
      // Others can write to /tmp, too, and may have put a link there.
      const found = lstatSync(folder, { throwIfNoEntry: false })
      if (found?.isDirectory() === true && found.uid === uid) removeSocketFolder(join(folder, SOCKET))
    }
  }
}

function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}
