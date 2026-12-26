import type { LinkOutcome } from '@shared/ipc'
import { isLinkTarget } from '@shared/links'
import type { LinkDesk } from './link-desk'
import { findLocalFile, localPath } from './local-file'
import { wouldRun } from './would-run'

export interface LinkOpenerOptions {
  readonly desk: LinkDesk
  /** The name of this machine, which may change with the network. */
  readonly host: () => string
}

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
    const file = named === null ? null : await findLocalFile(named)
    if (file === null) return 'refused'
    const { path, stats } = file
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
