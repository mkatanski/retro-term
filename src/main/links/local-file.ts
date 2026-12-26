import type { Stats } from 'node:fs'
import { stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { isSameHost } from '@shared/links'
import { followPath } from '../files/follow-path'

/** What compilers write behind a file: a line, and maybe a column. */
const POSITION = /(?::\d{1,9}){1,2}$/

export const withoutPosition = (path: string): string => path.replace(POSITION, '')

/** The path that a file address names on this machine, or null. */
export function localPath(url: URL, host: string): string | null {
  if (!isSameHost(url.hostname, host)) return null
  const local = new URL(url)
  local.hostname = ''
  try {
    return fileURLToPath(local)
  } catch {
    return null
  }
}

export interface LocalFile {
  /** Of the file itself, wherever symbolic links lead. */
  readonly path: string
  readonly stats: Stats
  /** It is there under a shorter name, without the line and column behind it. */
  readonly hasPosition: boolean
}

const resolved = (path: string): Promise<string | null> => followPath(path).catch(() => null)

/** The file or folder of this name, with or without a line and a column behind it; null when this machine has none. No other machine is asked. */
export async function findLocalFile(named: string): Promise<LocalFile | null> {
  const exact = await resolved(named)
  const path = exact ?? (await resolved(withoutPosition(named)))
  if (path === null) return null
  const stats = await stat(path)
  return stats.isFile() || stats.isDirectory() ? { path, stats, hasPosition: exact === null } : null
}
