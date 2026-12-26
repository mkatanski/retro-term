import type { IBufferCell, Terminal } from '@xterm/headless'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Params {
  readonly params: ArrayLike<number>
  readonly length: number
  hasSubParams(index: number): boolean
  getSubParams(index: number): ArrayLike<number> | null
}
interface Internals {
  readonly _inputHandler: {
    /** Returns how many more parameters belong to the colour. */
    _extractColor(params: Params, at: number, attributes: object): number
  }
}
interface Setter {
  readonly set?: (this: object, value: number) => void
}

const RGB = 2

/**
 * `38:2:r:g:b`, which leaves out the colour space before the red, is what many programs write. xterm takes the red for
 * the colour space. The same goes for 48 and 58.
 */
function repairShortForm(terminal: Terminal): void {
  const { _core: { _inputHandler: handler } } = terminal as Terminal & { readonly _core: Internals }
  const extractColor = handler._extractColor.bind(handler)
  handler._extractColor = (params, at, attributes) => {
    const rest = params.hasSubParams(at) ? params.getSubParams(at) : null
    if (rest?.length !== 4 || rest[0] !== RGB) return extractColor(params, at, attributes)
    const all = [params.params[at] ?? 0, ...Array.from(rest)]
    extractColor({ params: all, length: all.length, hasSubParams: () => false, getSubParams: () => null }, 0, attributes)
    return 0
  }
}

const repaired = new WeakSet<object>()

/** SGR 59 takes the colour of the underline away, but xterm makes it white: it keeps -1 in too few bits. */
function repairNoLineColor(terminal: Terminal): void {
  const { extended } = terminal.buffer.active.getNullCell() as IBufferCell & { readonly extended: object }
  // All cells of all terminals share it.
  const prototype = Object.getPrototypeOf(extended) as object
  const { set } = (Object.getOwnPropertyDescriptor(prototype, 'underlineColor') ?? {}) as Setter
  if (set === undefined || repaired.has(prototype)) return
  repaired.add(prototype)
  Object.defineProperty(prototype, 'underlineColor', {
    set(this: object, value: number) { set.call(this, value === -1 ? 0 : value) },
  })
}

/** Colours that xterm gets wrong (COLOR-05, TEXT-12). */
export function repairColors(terminal: Terminal): void {
  repairShortForm(terminal)
  repairNoLineColor(terminal)
}
