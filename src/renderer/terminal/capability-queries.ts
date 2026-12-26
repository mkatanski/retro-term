import type { Terminal } from '@xterm/headless'
import { sgrOf, type Attributes } from './attribute-report'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Internals {
  readonly _inputHandler: { readonly _curAttrData: Attributes }
}

/** By their names in terminfo; %p1 and the like are filled in by the program. */
const CAPABILITIES: ReadonlyMap<string, string> = new Map([
  ['TN', 'xterm-256color'],
  ['Co', '256'],
  /** Bits of red, green and blue. */
  ['RGB', '8/8/8'],
  ['Smulx', '\x1b[4:%p1%dm'],
  ['Setulc', '\x1b[58:2::%p1%{65536}%/%d:%p1%{256}%/%{255}%&%d:%p1%{255}%&%dm'],
])

/** Names in one question, and digits in one name (NFR-09). */
const MOST_NAMES = 32
const LONGEST_NAME = 32
const HEX = /^(?:[\da-f]{2})+$/i

const decode = (hex: string): string => hex.replace(/../g, (byte) => String.fromCharCode(Number.parseInt(byte, 16)))
const encode = (text: string): string => Array.from(text, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('')

function capabilityAnswer(name: string): string {
  if (name.length > LONGEST_NAME || !HEX.test(name)) return '\x1bP0+r\x1b\\'
  const value = CAPABILITIES.get(decode(name))
  return value === undefined ? `\x1bP0+r${name}\x1b\\` : `\x1bP1+r${name}=${encode(value)}\x1b\\`
}

/**
 * Tells programs what this terminal can do, so that they need no configuration (TERM-12): DECRQSS for SGR says with
 * what they are writing, and XTGETTCAP what stands in the terminfo of a terminal like this.
 */
export function answerCapabilityQueries(terminal: Terminal, reply: (answer: string) => void): void {
  const { _core: { _inputHandler: handler } } = terminal as Terminal & { readonly _core: Internals }
  terminal.parser.registerDcsHandler({ intermediates: '$', final: 'q' }, (setting) => {
    // xterm knows the other settings, but says of SGR that nothing is set.
    if (setting !== 'm') return false
    reply(`\x1bP1$r${sgrOf(handler._curAttrData)}m\x1b\\`)
    return true
  })
  terminal.parser.registerDcsHandler({ intermediates: '+', final: 'q' }, (names) => {
    for (const name of names.split(';', MOST_NAMES)) reply(capabilityAnswer(name))
    return true
  })
}
