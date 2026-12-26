import type { IUnicodeVersionProvider } from '@xterm/headless'
import { Unicode11Addon } from '@xterm/addon-unicode11/lib/addon-unicode11.mjs'

function load(): IUnicodeVersionProvider {
  const registered: IUnicodeVersionProvider[] = []
  new Unicode11Addon().activate({ unicode: { register: (provider) => { registered.push(provider) } } })
  const [provider] = registered
  if (provider === undefined) throw new Error('The Unicode 11 addon registered no width table')
  return provider
}

/** The columns that single characters take (TERM-03). */
export const unicode11 = load()
