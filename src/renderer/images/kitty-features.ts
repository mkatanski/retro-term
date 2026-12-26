import type { KittyControl } from './kitty-control'
import { MAX_SIDE } from './limits'

/** Whether pictures can be sent this way, see PictureFiles.reads. */
type Reads = (medium: string) => boolean

/** Whether a value works. It is a number unless the key takes a letter, and never the default. */
type Works = (value: number, control: KittyControl, reads: Reads) => boolean

const always: Works = () => true
const one: Works = (value) => value === 1
const isPositive: Works = (value) => value > 0
const isSide: Works = (value) => value > 0 && value <= MAX_SIDE
const fromFile: Works = (value, _, reads) => value > 0 && reads('f')

const DATA: Readonly<Record<string, Works>> = {
  t: (_, { medium }, reads) => medium !== 'd' && reads(medium),
  f: (value) => value === 24 || value === 100,
  o: (_, { compression, format }) => compression === 'z' && format !== 100,
  s: isSide, v: isSide, S: fromFile, O: fromFile,
}
const PLACE: Readonly<Record<string, Works>> = {
  p: isPositive, x: isPositive, y: isPositive, w: isPositive, h: isPositive, X: isPositive, Y: isPositive, c: isPositive, r: isPositive,
  C: one, U: one, z: always, P: isPositive, Q: isPositive, H: always, V: always,
}
/** What delete commands know, in lower case. */
export const DELETIONS = 'aincpqrxyzf'

const KEYS: Readonly<Partial<Record<string, Readonly<Record<string, Works>>>>> = {
  t: DATA,
  q: DATA,
  T: { ...DATA, ...PLACE },
  p: PLACE,
  f: { ...DATA, x: isPositive, y: isPositive, c: isPositive, r: isPositive, z: always, X: one, Y: isPositive },
  a: { s: (value) => value >= 1 && value <= 3, v: isPositive, r: isPositive, c: isPositive, z: always },
  c: { r: isPositive, c: isPositive, x: isPositive, y: isPositive, w: isPositive, h: isPositive, X: isPositive, Y: isPositive, C: one },
  d: {
    d: (_, { target }) => target.length === 1 && target !== 'a' && DELETIONS.includes(target.toLowerCase()),
    p: isPositive, x: isPositive, y: isPositive, z: always, r: isPositive,
  },
}
const LETTERS = new Set(['t', 'o', 'd'])

/**
 * The answer to "do you know this?": every key that the question gives, was it given to the action that `e` names, when
 * it does something here with that value. Nothing at all for an action that there is not.
 */
export function supportedKeys(control: KittyControl, reads: Reads): readonly string[] {
  const { asks, values } = control
  const works = asks.length === 1 ? KEYS[asks] : undefined
  if (works === undefined) return []
  const known = [...values].filter(([key, text]) => {
    const value = Number(text)
    if (!LETTERS.has(key) && (!Number.isSafeInteger(value) || value === 0)) return false
    return Object.hasOwn(works, key) && works[key]?.(value, control, reads) === true
  })
  return [`e=${asks}`, ...known.map(([key, text]) => `${key}=${text}`)]
}
