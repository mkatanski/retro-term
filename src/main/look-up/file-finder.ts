import { basename, join } from 'node:path'
import type { NamedFiles } from '@shared/ipc'
import { findLocalFile, localPath, withoutPosition } from '../links/local-file'

/** A file that is there. */
export interface FoundFile {
  readonly path: string
  /** What the text calls it, without its folders. */
  readonly name: string
}

/** The first file that exists of those a text may name, or the one that the link in it leads to (APP-16). */
export type FileFinder = (files: NamedFiles, link: string | null) => Promise<FoundFile | null>

export interface FileFinderOptions {
  readonly home: string
  /** The name of this machine, which may change with the network. */
  readonly host: () => string
  /** The program that has the terminal of a shell. */
  readonly jobOf: (session: string) => Promise<string | null>
  /** Milliseconds; somebody waits for the menu. */
  readonly limit?: number
}

/** Whether a path that was found is still the same file. */
export const isStillThere = (path: string): Promise<boolean> => findLocalFile(path).then((file) => file?.path === path, () => false)

const LIMIT_MS = 1000
/** Programs that show the text of another machine, or of one within this one. Its shell may not say so (OSC 7). */
const ELSEWHERE: ReadonlySet<string> = new Set([
  'ssh', 'slogin', 'autossh', 'sshpass', 'mosh', 'mosh-client', 'et', 'telnet', 'rlogin', 'sftp', 'ftp', 'lftp',
  'docker', 'podman', 'nerdctl', 'kubectl', 'oc', 'limactl', 'colima', 'orb', 'multipass', 'vagrant',
])

export function createFileFinder({ home, host, jobOf, limit = LIMIT_MS }: FileFinderOptions): FileFinder {
  const pathOf = (name: string, folder: string | null): string | null => {
    if (name.startsWith('/')) return name
    if (name.startsWith('~/')) return join(home, name.slice(2))
    return folder === null ? null : join(folder, name)
  }

  const search = async ({ session, folder, names }: NamedFiles, link: string | null): Promise<FoundFile | null> => {
    const url = link !== null && URL.canParse(link) ? new URL(link) : null
    const paths = url?.protocol === 'file:' ? [localPath(url, host())] : names.map((name) => pathOf(name, folder))
    for (const path of paths) {
      const file = path === null ? null : await findLocalFile(path).catch(() => null)
      if (path === null || file === null) continue
      const job = await jobOf(session)
      return job !== null && ELSEWHERE.has(job) ? null : { path: file.path, name: basename(file.hasPosition ? withoutPosition(path) : path) }
    }
    return null
  }

  /** Also a search that nobody waits for any more: a disk without an answer holds up one thread for the files, never all. */
  let isRunning = false
  return (files, link) => {
    if (isRunning) return Promise.resolve(null)
    isRunning = true
    return new Promise((resolve) => {
      const timer = setTimeout(() => { resolve(null) }, limit)
      void search(files, link).catch(() => null).then((file) => {
        isRunning = false
        clearTimeout(timer)
        resolve(file)
      })
    })
  }
}
