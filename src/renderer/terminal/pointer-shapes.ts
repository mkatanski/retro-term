import type { Terminal } from '@xterm/headless'

/** The names of https://sw.kovidgoyal.net/kitty/pointer-shapes/, all of them values of CSS `cursor`. `none` is not one: nobody may hide the pointer. */
export const POINTER_SHAPES = [
  'alias', 'cell', 'copy', 'crosshair', 'default', 'e-resize', 'ew-resize', 'grab', 'grabbing', 'help', 'move', 'n-resize', 'ne-resize', 'nesw-resize',
  'no-drop', 'not-allowed', 'ns-resize', 'nw-resize', 'nwse-resize', 'pointer', 'progress', 's-resize', 'se-resize', 'sw-resize', 'text', 'vertical-text',
  'w-resize', 'wait', 'zoom-in', 'zoom-out',
] as const
export type PointerShape = (typeof POINTER_SHAPES)[number]

const shapes: ReadonlyMap<string, PointerShape> = new Map(POINTER_SHAPES.map((shape) => [shape, shape]))

/** The one over the text, also while a program has the mouse. */
const USUAL: PointerShape = 'text'
/** Shapes on top of one another; one more drops the oldest (NFR-09). */
const MOST_SAVED = 16
/** Names in one sequence; whatever follows is left out (NFR-09). */
const MOST_NAMES = 64

/** Follows which shape the programs of a terminal want the pointer to have (INPUT-22). */
export class PointerShapes {
  private readonly buffer: Terminal['buffer']
  /** For each screen, the current one last. Null is the usual one. */
  private readonly stacks: Record<Terminal['buffer']['active']['type'], (PointerShape | null)[]> = { normal: [], alternate: [] }

  constructor({ parser, buffer }: Pick<Terminal, 'parser' | 'buffer'>, onReply: (reply: string) => void) {
    this.buffer = buffer
    parser.registerOscHandler(22, (data) => {
      const [, action = '', names = ''] = /^([=><?]?)(.*)$/s.exec(data) ?? []
      this.run(action, names, onReply)
      return true
    })
    const reset = (): boolean => {
      this.forget()
      return false
    }
    parser.registerEscHandler({ final: 'c' }, reset)
    parser.registerCsiHandler({ intermediates: '!', final: 'p' }, reset)
  }

  /** The one that the program on the screen wants; null for the usual one. */
  get current(): PointerShape | null {
    return this.stack.at(-1) ?? null
  }

  /** Whoever asked for them is gone. */
  forget(): void {
    this.stacks.normal = []
    this.stacks.alternate = []
  }

  private get stack(): (PointerShape | null)[] {
    return this.stacks[this.buffer.active.type]
  }

  private run(action: string, list: string, onReply: (reply: string) => void): void {
    const names = list.split(',', MOST_NAMES)
    if (action === '<') this.stack.pop()
    else if (action === '?') onReply(`\x1b]22;${names.map((name) => this.answer(name)).join(',')}\x1b\\`)
    else if (action === '>') for (const name of names) this.push(shapes.get(name))
    else for (const name of names) this.set(name === '' ? null : shapes.get(name))
  }

  private push(shape: PointerShape | undefined): void {
    if (shape === undefined) return
    this.stack.push(shape)
    if (this.stack.length > MOST_SAVED) this.stack.shift()
  }

  private set(shape: PointerShape | null | undefined): void {
    if (shape === undefined) return
    this.stack[Math.max(0, this.stack.length - 1)] = shape
  }

  private answer(name: string): string {
    if (name === '__current__') return this.current ?? '0'
    if (name === '__default__' || name === '__grabbed__') return USUAL
    return shapes.has(name) ? '1' : '0'
  }
}
