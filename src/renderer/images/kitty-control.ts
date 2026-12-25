/** The control data of a kitty graphics command, with the defaults of the protocol. */
export interface KittyControl {
  readonly action: string
  /** 1 suppresses OK, 2 errors as well. */
  readonly quiet: number
  readonly format: number
  readonly medium: string
  readonly compression: string
  readonly more: boolean
  readonly image: number
  readonly number: number
  readonly placement: number
  readonly width: number
  readonly height: number
  readonly x: number
  readonly y: number
  readonly cropWidth: number
  readonly cropHeight: number
  readonly cols: number
  readonly rows: number
  readonly offsetX: number
  readonly offsetY: number
  readonly staysPut: boolean
  readonly z: number
  /** What a delete command means. */
  readonly target: string
  readonly isVirtual: boolean
  readonly isRelative: boolean
  /** Everything that was given. */
  readonly keys: ReadonlySet<string>
}

const MAX_NUMBER = 0xffffffff
const NUMBER = /^-?\d{1,10}$/

export function parseKittyControl(header: string): KittyControl {
  const values = new Map(header.split(',').flatMap((part): [string, string][] => (/^[A-Za-z]=./.test(part) ? [[part.charAt(0), part.slice(2)]] : [])))
  const signed = (key: string): number => {
    const text = values.get(key) ?? ''
    const value = NUMBER.test(text) ? Number(text) : 0
    return Math.abs(value) <= MAX_NUMBER ? value : 0
  }
  const count = (key: string, fallback = 0): number => (values.has(key) ? Math.max(0, signed(key)) : fallback)
  const letter = (key: string, fallback: string): string => values.get(key) ?? fallback
  return {
    action: letter('a', 't'), quiet: count('q'), format: count('f', 32), medium: letter('t', 'd'), compression: letter('o', ''), more: count('m') === 1,
    image: count('i'), number: count('I'), placement: count('p'), width: count('s'), height: count('v'),
    x: count('x'), y: count('y'), cropWidth: count('w'), cropHeight: count('h'), cols: count('c'), rows: count('r'),
    offsetX: count('X'), offsetY: count('Y'), staysPut: count('C') === 1, z: signed('z'), target: letter('d', 'a'),
    isVirtual: count('U') === 1, isRelative: count('P') > 0, keys: new Set(values.keys()),
  }
}
