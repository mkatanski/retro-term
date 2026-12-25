/** The only addresses that are ever links (LINK-01, LINK-04). */
export const LINK_SCHEMES = ['http', 'https', 'ftp', 'file', 'mailto'] as const
export type LinkScheme = (typeof LINK_SCHEMES)[number]

export const MAX_LINK_LENGTH = 2048

const SCHEME = /^([a-z]+):/i

export function linkScheme(target: string): LinkScheme | null {
  const scheme = SCHEME.exec(target)?.[1]?.toLowerCase()
  return LINK_SCHEMES.find((known) => known === scheme) ?? null
}

/** Whether something that a program calls an address may be one. */
export const isLinkTarget = (target: string): boolean =>
  target.length <= MAX_LINK_LENGTH && linkScheme(target) !== null && !/\p{Cc}/u.test(target)

const bareName = (host: string): string => host.toLowerCase().replace(/\.local$/, '')

/** Whether the host of a file address is the machine called `own`. Some tools leave out the ".local" of macOS. */
export function isSameHost(host: string, own: string): boolean {
  const name = bareName(host)
  return host === '' || name === 'localhost' || (name !== '' && name === bareName(own))
}
