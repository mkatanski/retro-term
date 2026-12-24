const SYSTEM_FAMILIES = ['"SF Mono"', 'Menlo', 'monospace']
/**
 * Fonts with the icons that prompts and status lines use. The browser does not search the installed fonts for
 * private-use characters, so they have to be named: the one with nothing but icons, then the most common others.
 */
const ICON_FAMILIES = [
  'Symbols Nerd Font Mono', 'Symbols Nerd Font', 'MesloLGS NF',
  ...['JetBrainsMono', 'MesloLGS', 'MesloLGM', 'FiraCode', 'Hack', 'CaskaydiaCove', 'CaskaydiaMono', 'SauceCodePro', 'UbuntuMono', 'RobotoMono', 'Iosevka', 'GeistMono']
    .flatMap((name) => [`${name} Nerd Font Mono`, `${name} Nerd Font`]),
].map((name) => `"${name}"`)

const SYSTEM_FAMILY = SYSTEM_FAMILIES.join(', ')
const ICON_FAMILY = [...ICON_FAMILIES, ...SYSTEM_FAMILIES].join(', ')

/** Characters without a meaning of their own; what they show is up to the font. */
export const isPrivateUse = (grapheme: string): boolean => /^\p{Co}/u.test(grapheme)

/** CSS font family for a character that VT323 does not have. */
export const fallbackFamily = (grapheme: string): string => (isPrivateUse(grapheme) ? ICON_FAMILY : SYSTEM_FAMILY)
