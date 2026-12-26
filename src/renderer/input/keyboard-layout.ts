/** What a key gives without any modifier; undefined for a key that types nothing or is not known. */
export type KeyboardLayout = (code: string) => string | undefined

const US_SIGNS: Readonly<Record<string, string>> = {
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', Space: ' ',
}

/** What Shift makes of them on a US keyboard. */
const US_SHIFTED: Readonly<Record<string, string>> = {
  1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')',
  '-': '_', '=': '+', '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"', ',': '<', '.': '>', '/': '?', '`': '~',
}

/** The keyboard that programs mean by a key at a place. */
export const US_LAYOUT: KeyboardLayout = (code) =>
  /^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(code)?.[1] ?? US_SIGNS[code]

/** The sign that a key types. On a layout without Latin letters it is the one that a US keyboard has at this place. */
export function latinKey({ key, code, shiftKey, altKey }: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'altKey'>): string {
  // Option makes letters of its own, which nobody means as a key.
  if (altKey || !/^\p{L}$/u.test(key) || /^[a-z]$/i.test(key)) return key
  const letter = US_LAYOUT(code) ?? key
  return shiftKey ? letter.toUpperCase() : letter
}

/**
 * What a key would type without Option, or undefined for one that types nothing. The browser tells only what a key gives
 * without Shift, so a shifted sign is that of a US keyboard, as it is on a Polish one.
 */
export function withoutOption(layout: KeyboardLayout, { code, shiftKey, capsLock }: { readonly code: string; readonly shiftKey: boolean; readonly capsLock: boolean }): string | undefined {
  const plain = layout(code)
  if (plain === undefined) return undefined
  if (/^\p{L}$/u.test(plain)) return shiftKey === capsLock ? plain : plain.toUpperCase()
  return shiftKey ? US_SHIFTED[plain] ?? plain : plain
}

interface Keyboard {
  getLayoutMap(): Promise<ReadonlyMap<string, string>>
}

declare global {
  interface Navigator {
    /** Chromium has this, but it is no standard, so TypeScript does not know it. */
    readonly keyboard?: Keyboard
  }
}

export interface LiveLayout {
  readonly layout: KeyboardLayout
  /** The user may have chosen another one while the window was not in front. */
  readonly refresh: () => void
}

/** The layout of this machine. Until it is known, and where it cannot be, a US one. */
export function createLiveLayout({ keyboard }: Pick<Navigator, 'keyboard'>): LiveLayout {
  let known: ReadonlyMap<string, string> = new Map()
  const refresh = (): void => {
    keyboard?.getLayoutMap().then((map) => { known = map }, (error: unknown) => { console.warn('The keyboard layout is not known', error) })
  }
  refresh()
  return { layout: (code) => known.get(code) ?? US_LAYOUT(code), refresh }
}
