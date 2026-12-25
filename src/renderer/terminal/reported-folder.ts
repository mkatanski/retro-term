import { isSameHost } from '@shared/links'

/** What a shell says about where it is (OSC 7). */
export interface ReportedFolder {
  readonly host: string
  readonly path: string
}

/** Longer paths are none on macOS. */
const MAX_PATH_LENGTH = 1024
/** Each character of the path may be sent as three bytes of three characters each, behind the name of a host. */
const MAX_ADDRESS_LENGTH = 9 * MAX_PATH_LENGTH + 512
const FILE_ADDRESS = /^file:\/\/([^/]*)(\/.*)$/is

function decoded(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    // Written as it is, with a per cent sign of its own.
    return path
  }
}

/** Read by hand: a URL would take "?" and "#" for its own, and shells do not always encode them. */
export function parseFolder(data: string): ReportedFolder | null {
  if (data.length > MAX_ADDRESS_LENGTH) return null
  const [, host = '', address = ''] = FILE_ADDRESS.exec(data) ?? []
  const path = decoded(address)
  return path === '' || path.length > MAX_PATH_LENGTH || path.includes('\0') ? null : { host, path }
}

/** The path, if it means anything on the machine of that name. */
export const folderOn = (own: string, folder: ReportedFolder | null): string | null =>
  folder !== null && isSameHost(folder.host, own) ? folder.path : null
