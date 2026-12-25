/** What a key gives without any modifier; undefined for a key that types nothing or is not known. */
export type KeyboardLayout = (code: string) => string | undefined

const US_SIGNS: Readonly<Record<string, string>> = {
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', Space: ' ',
}

/** The keyboard that programs mean by a key at a place. */
export const US_LAYOUT: KeyboardLayout = (code) =>
  /^Key([A-Z])$/.exec(code)?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(code)?.[1] ?? US_SIGNS[code]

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
