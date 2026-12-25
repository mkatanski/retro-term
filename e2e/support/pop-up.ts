import type { Cell } from './geometry'
import type { Terminal } from './terminal'

/** The menu under the pointer. In a test it is a double: a real one would wait for the user. */
export interface PopUpState {
  readonly shown: number
  readonly labels: readonly string[]
  readonly disabled: readonly string[]
}

export const popUp = (term: Terminal): Promise<PopUpState> =>
  term.app.evaluate(() => {
    if (globalThis.retroTermMain === undefined) throw new Error('retroTermMain is missing')
    const { shown, labels, disabled } = globalThis.retroTermMain.popUp
    return { shown, labels: [...labels], disabled: [...disabled] }
  })

export const choose = (term: Terminal, label: string): Promise<void> =>
  term.app.evaluate((_, chosen) => { globalThis.retroTermMain?.popUp.choose(chosen) }, label)

export async function rightClick(term: Terminal, cell: Cell): Promise<void> {
  const { x, y } = await term.cellPoint(cell)
  await term.page.mouse.click(x, y, { button: 'right' })
}
