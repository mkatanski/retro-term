import type { Terminal } from '@xterm/headless'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Eraser {
  eraseInDisplay(params: { readonly params: readonly number[] }, keepProtected: boolean): boolean
  insertLines: RowMover
  deleteLines: RowMover
  scrollUp: RowMover
  scrollDown: RowMover
}

type RowMover = (params: { readonly params: readonly number[] }) => boolean

/** Tells when `CSI how J` erases a part of the screen: before, and after with its markers gone. */
export function watchErasing(terminal: Terminal, { before, after }: { readonly before: (how: number) => void; readonly after: () => void }): void {
  const eraser = eraserOf(terminal)
  const erase = eraser.eraseInDisplay.bind(eraser)
  eraser.eraseInDisplay = (params, keepProtected) => {
    before(params.params[0] ?? 0)
    const isDone = erase(params, keepProtected)
    after()
    return isDone
  }
}

/** Tells when `CSI L`, `M`, `S` or `T` takes rows out of the screen: before, and after with their markers gone. */
export function watchRemoving(terminal: Terminal, { before, after }: { readonly before: () => void; readonly after: () => void }): void {
  const eraser = eraserOf(terminal)
  for (const name of ['insertLines', 'deleteLines', 'scrollUp', 'scrollDown'] as const) {
    const remove = eraser[name].bind(eraser)
    eraser[name] = (params) => {
      before()
      const isDone = remove(params)
      after()
      return isDone
    }
  }
}

function eraserOf(terminal: Terminal): Eraser {
  const { _core } = terminal as unknown as { readonly _core: { readonly _inputHandler: Eraser } }
  return _core._inputHandler
}
