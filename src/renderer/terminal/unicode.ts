import type { IUnicodeVersionProvider, Terminal } from '@xterm/headless'
import { Unicode11Addon } from '@xterm/addon-unicode11/lib/addon-unicode11.mjs'

function loadUnicode11(): IUnicodeVersionProvider {
  const registered: IUnicodeVersionProvider[] = []
  new Unicode11Addon().activate({ unicode: { register: (provider) => { registered.push(provider) } } })
  const [provider] = registered
  if (provider === undefined) throw new Error('The Unicode 11 addon registered no width table')
  return provider
}

const unicode11 = loadUnicode11()

/** Makes the terminal use Unicode 11 widths, under which emoji take two columns. */
export function useUnicode11(terminal: Terminal): void {
  terminal.unicode.register(unicode11)
  terminal.unicode.activeVersion = unicode11.version
}

/** Columns that one grapheme takes: 1 or 2. */
export function textWidth(grapheme: string): 1 | 2 {
  return [...grapheme].some((char) => unicode11.wcwidth(char.codePointAt(0) ?? 0) === 2) ? 2 : 1
}
