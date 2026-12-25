import { realpath, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { LinkOutcome } from '@shared/ipc'
import { isLinkTarget, isSameHost } from '@shared/links'
import type { LinkDesk } from './link-desk'
import { wouldRun } from './would-run'

export interface LinkOpenerOptions {
  readonly desk: LinkDesk
  /** The name of this machine, which may change with the network. */
  readonly host: () => string
}

/** Folders in which macOS looks for other machines as soon as somebody asks for a name there. */
const NETWORK = /^\/(?:\/|net(?:\/|$)|network(?:\/|$))/i
/** What compilers write behind a file: a line, and maybe a column. */
const POSITION = /(?::\d{1,9}){1,2}$/

/** The path of a file on this machine, or null. */
function localPath(url: URL, host: string): string | null {
  if (!isSameHost(url.hostname, host)) return null
  const local = new URL(url)
  local.hostname = ''
  try {
    const path = fileURLToPath(local)
    return NETWORK.test(path) ? null : path
  } catch {
    return null
  }
}

/** The file itself, wherever symbolic links lead; null when there is none. */
const resolved = (path: string): Promise<string | null> => realpath(path).catch(() => null)

/**
 * Opens the addresses that programs print (LINK-04). They come from anywhere, so nothing is opened that could run:
 * the Finder shows it instead.
 */
export function createLinkOpener({ desk, host }: LinkOpenerOptions): (target: string) => Promise<LinkOutcome> {
  const openAddress = async (address: string): Promise<LinkOutcome> => {
    try {
      await desk.openAddress(address)
      return 'opened'
    } catch {
      return 'refused'
    }
  }

  const openFile = async (url: URL): Promise<LinkOutcome> => {
    const named = localPath(url, host())
    if (named === null) return 'refused'
    const path = (await resolved(named)) ?? (await resolved(named.replace(POSITION, '')))
    if (path === null || NETWORK.test(path)) return 'refused'
    const stats = await stat(path)
    if (!stats.isFile() && !stats.isDirectory()) return 'refused'
    if (!(await wouldRun(path, stats)) && (await desk.openFile(path))) return 'opened'
    desk.showFile(path)
    return 'shown'
  }

  return async (target) => {
    if (!isLinkTarget(target) || !URL.canParse(target)) return 'refused'
    const url = new URL(target)
    if (url.protocol !== 'file:') return openAddress(url.href)
    return openFile(url).catch(() => 'refused')
  }
}
