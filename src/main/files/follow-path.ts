import { lstat, readlink } from 'node:fs/promises'
import { dirname, join, normalize } from 'node:path'

/** As many as macOS follows itself. */
const MOST_LINKS = 32
/** The volume with everything that is not of macOS: its folders have a second name there. */
const DATA_VOLUME = /^(?:\/System\/Volumes\/Data(?=\/|$))+/i
/**
 * Folders in which macOS looks for other machines as soon as somebody asks for a name there, devices, and names with a
 * meaning of their own such as /.nofollow and /.vol.
 */
const OFF_LIMITS = /^\/(?:(?:net|network|home|dev)(?:\/|$)|\.)/i

const partsOf = (path: string): string[] => path.split('/').filter((part) => part !== '' && part !== '.')

/**
 * The one form of a path in which everything here works with it. Null with a way back in it: that goes somewhere else
 * behind a link than it looks, and no program needs it.
 */
export function plainPath(path: string): string | null {
  const parts = partsOf(path)
  return path.startsWith('/') && parts.length > 0 && !parts.includes('..') ? `/${parts.join('/')}` : null
}

/** Whether merely asking for this plain path may do something, such as looking for another machine. */
export const isOffLimits = (path: string): boolean => OFF_LIMITS.test(path.replace(DATA_VOLUME, ''))

/** The same for any path as it is written, for who may not ask the disk. Links are not seen. */
export const looksOffLimits = (path: string): boolean => isOffLimits(normalize(path))

/** Where a path leads, without any links. Looks at every step before it is taken: null when one is off limits. */
export async function followPath(path: string): Promise<string | null> {
  const ahead = partsOf(path)
  let at = '/'
  let links = 0
  for (let part = ahead.shift(); part !== undefined; part = ahead.shift()) {
    if (part === '..') {
      at = dirname(at)
      continue
    }
    const next = join(at, part)
    if (isOffLimits(next)) return null
    if (!(await lstat(next)).isSymbolicLink()) {
      at = next
      continue
    }
    links += 1
    if (links > MOST_LINKS) return null
    const target = await readlink(next)
    if (target.startsWith('/')) at = '/'
    ahead.unshift(...partsOf(target))
  }
  return at
}
