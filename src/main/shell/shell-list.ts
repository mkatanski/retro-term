import { readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import type { ShellInfo, ShellList } from '@shared/ipc'
import { findShell, isExecutableFile, KNOWN_SHELLS, shellKind, type ShellChoice } from './find-shell'

/** Only a careful user enters in /etc/shells what a package manager has installed. */
const packageFolders = (home: string, user: string): readonly string[] => [
  '/opt/homebrew/bin',
  // Homebrew's on an Intel Mac, but others install there, too.
  '/usr/local/bin',
  '/opt/local/bin',
  join(home, '.nix-profile/bin'),
  `/etc/profiles/per-user/${user}/bin`,
  '/run/current-system/sw/bin',
  '/nix/var/nix/profiles/default/bin',
  join(home, '.cargo/bin'),
]

const ORIGINS: readonly (readonly [RegExp, string])[] = [
  [/^\/(?:usr\/)?bin$/, 'macOS'],
  [/^\/opt\/homebrew\//, 'Homebrew'],
  [/^\/usr\/local\/bin$/, '/usr/local'],
  [/^\/opt\/local\//, 'MacPorts'],
  [/\/\.nix-profile\/|^\/nix\/|^\/run\/current-system\/|^\/etc\/profiles\//, 'Nix'],
  [/\/\.cargo\/bin$/, 'Cargo'],
]

export interface ShellPlaces {
  readonly home: string
  readonly user: string
  readonly etcShells: () => string
  /** Null for what cannot be started. */
  readonly realFile: (path: string) => string | null
}

/** Every shell that can be started, each once. Only files are looked at; nothing is run for it. */
export function findShells({ home, user, etcShells, realFile }: ShellPlaces, chosen: string): ShellInfo[] {
  const listed = etcShells().split('\n').map((line) => line.replace(/#.*/, '').trim())
  const installed = packageFolders(home, user).flatMap((folder) => KNOWN_SHELLS.map((name) => join(folder, name)))
  const paths = new Map<string, string>()
  for (const path of [...listed, ...installed, chosen].filter(isAbsolute)) {
    const file = realFile(path)
    if (file !== null && (path === chosen || !paths.has(file))) paths.set(file, path)
  }
  const shells = nameApart([...paths.values()]).map(({ path, name }) => ({ path, name, integrated: shellKind(path) !== 'other' }))
  return shells.sort((one, other) => Number(other.integrated) - Number(one.integrated) || compare(basename(one.path), basename(other.path)))
}

export function listShells(choice: ShellChoice, { home, user }: Pick<ShellPlaces, 'home' | 'user'>): ShellList {
  return {
    system: findShell({ ...choice, chosen: '' }, isExecutableFile),
    shells: findShells({ home, user, etcShells, realFile }, choice.chosen),
  }
}

const compare = (one: string, other: string): number => (one < other ? -1 : Number(one > other))

/** The base name, and where the shell comes from if there is another of that name. */
function nameApart(paths: readonly string[]): { readonly path: string; readonly name: string }[] {
  const ways = [
    (path: string) => basename(path),
    (path: string) => `${basename(path)} (${originOf(dirname(path))})`,
    (path: string) => `${basename(path)} (${dirname(path)})`,
  ] as const
  return paths.map((path) => {
    const isUnique = (way: (path: string) => string): boolean => paths.filter((other) => way(other) === way(path)).length === 1
    return { path, name: (ways.find(isUnique) ?? ways[2])(path) }
  })
}

const originOf = (folder: string): string => ORIGINS.find(([pattern]) => pattern.test(folder))?.[1] ?? folder

function etcShells(): string {
  try {
    return readFileSync('/etc/shells', 'utf8')
  } catch {
    return ''
  }
}

function realFile(path: string): string | null {
  if (!isExecutableFile(path)) return null
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}
