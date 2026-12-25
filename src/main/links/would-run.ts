import type { Stats } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'

/** Types that macOS, or an app people have, runs, installs, mounts or follows when they are opened. */
const RUNNING_TYPES: ReadonlySet<string> = new Set([
  // Programs, and what Terminal takes for one.
  'app', 'command', 'tool', 'terminal', 'exe', 'com', 'bat', 'cmd', 'msi', 'ps1', 'vbs', 'jar', 'jnlp', 'class', 'air', 'saver', 'service', 'xpc', 'kext', 'plugin', 'bundle', 'component',
  // Scripts.
  'sh', 'bash', 'zsh', 'csh', 'tcsh', 'ksh', 'fish', 'nu', 'py', 'pyw', 'pyc', 'pyo', 'rb', 'pl', 'php', 'tcl', 'scpt', 'scptd', 'applescript', 'osax', 'jxa', 'workflow', 'action', 'caction', 'shortcut', 'playground',
  // Installers, disks and settings.
  'pkg', 'mpkg', 'dmg', 'iso', 'img', 'cdr', 'toast', 'sparseimage', 'sparsebundle', 'xip', 'mobileconfig', 'configprofile', 'prefpane', 'safariextz', 'wdgt', 'qlgenerator', 'mdimporter',
  // Files that lead somewhere else.
  'webloc', 'inetloc', 'fileloc', 'ftploc', 'afploc', 'mailloc', 'vncloc', 'url', 'desktop',
  // Documents with macros, or that may have them.
  'docm', 'dotm', 'xlsm', 'xltm', 'xlam', 'xlsb', 'pptm', 'potm', 'ppsm', 'ppam', 'slk', 'iqy', 'doc', 'dot', 'xls', 'xlt', 'xla', 'ppt', 'pot', 'pps', 'ppa',
])

const EXECUTE_BITS = 0o111

const MAGIC: readonly Buffer[] = [
  Buffer.from('#!'),
  ...['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe', 'cafebabf', 'bebafeca', 'bfbafeca'].map((bytes) => Buffer.from(bytes, 'hex')),
  // An alias of the Finder: it opens what it points to.
  Buffer.from('book\0\0\0\0mark'),
  // An installer.
  Buffer.from('xar!'),
]
const LONGEST_MAGIC = Math.max(...MAGIC.map((magic) => magic.length))

async function beginsLikeAProgram(path: string): Promise<boolean> {
  const file = await open(path, 'r')
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(LONGEST_MAGIC), 0, LONGEST_MAGIC, 0)
    const start = buffer.subarray(0, bytesRead)
    return MAGIC.some((magic) => start.subarray(0, magic.length).equals(magic))
  } finally {
    await file.close()
  }
}

const exists = (path: string): Promise<boolean> => stat(path).then(() => true, () => false)

/** Whether opening a file or folder may do more than show it (LINK-04). When in doubt, it does. */
export async function wouldRun(path: string, stats: Stats): Promise<boolean> {
  const type = extname(path).slice(1).toLowerCase()
  // Any folder with an extension may be a package for some app.
  if (stats.isDirectory()) return type !== '' || exists(join(path, 'Contents'))
  if (RUNNING_TYPES.has(type) || (stats.mode & EXECUTE_BITS) !== 0) return true
  return beginsLikeAProgram(path).catch(() => true)
}
